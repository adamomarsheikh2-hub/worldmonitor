// Best-effort article-body extraction. Google News gives redirect URLs, so we
// resolve them to the publisher URL (via Google's batchexecute endpoint), fetch
// the page, and readability-extract the main text. Any failure (paywall, bot
// block, JS-only page) returns null and the caller falls back to headline-only.
import { extractFromHtml } from '@extractus/article-extractor';
import { lookup } from 'node:dns/promises';
import { lookup as lookupCb, type LookupAddress } from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import { isIP, type LookupFunction } from 'node:net';
import { Readable } from 'node:stream';

const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36';
const MAX_CHARS = 6000;
const MAX_BYTES = 2 * 1024 * 1024;
const MAX_REDIRECTS = 3;

// ---- SSRF guard: article URLs come from third-party feeds, so never let one
// point the server at itself, the private network or cloud metadata. ----------
function privateV4(ip: string): boolean {
  const p = ip.split('.').map(Number);
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b] = p;
  return (
    a === 0 || a === 10 || a === 127 || // this-network, private, loopback
    (a === 100 && b >= 64 && b <= 127) || // carrier-grade NAT
    (a === 169 && b === 254) || // link-local / cloud metadata
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0) || // IETF protocol assignments
    (a === 198 && (b === 18 || b === 19)) || // benchmarking
    a >= 224 // multicast + reserved
  );
}

export function isPrivateAddress(ip: string): boolean {
  if (isIP(ip) === 4) return privateV4(ip);
  if (isIP(ip) !== 6) return true;
  const v6 = ip.toLowerCase().replace(/^\[|\]$/g, '');
  const mapped = v6.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return privateV4(mapped[1]);
  if (/^::ffff:[0-9a-f]{1,4}:[0-9a-f]{1,4}$/.test(v6)) return true; // hex-form mapped v4: refuse
  return (
    v6 === '::' || v6 === '::1' ||
    /^f[cd]/.test(v6) || // unique local fc00::/7
    /^fe[89ab]/.test(v6) || // link-local fe80::/10
    /^ff/.test(v6) || // multicast
    /^64:ff9b:/.test(v6) || // NAT64
    /^2002:/.test(v6) // 6to4 (can embed private v4)
  );
}

/** Throws unless the URL is http(s) to a public host. */
export async function assertPublicUrl(raw: string): Promise<URL> {
  const u = new URL(raw);
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error(`blocked protocol ${u.protocol}`);
  if (u.username || u.password) throw new Error('blocked credentials in URL');
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (!host || host === 'localhost' || /\.(localhost|local|internal|lan|home|corp|intranet)$/.test(host) || !host.includes('.') && !isIP(host)) {
    throw new Error(`blocked host ${host}`);
  }
  const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true, verbatim: true });
  if (!addrs.length || addrs.some((a) => isPrivateAddress(a.address))) throw new Error(`blocked address for ${host}`);
  return u;
}

// DNS lookup used for the actual connection: the address is checked at
// connect time, so a host can't pass the check and then resolve to a private
// address for the request (DNS rebinding).
const safeLookup: LookupFunction = (hostname, options, callback) => {
  lookupCb(hostname, { ...options, all: true, verbatim: true }, (err, addrs) => {
    if (err) return callback(err, '', 4);
    const list = addrs as unknown as LookupAddress[];
    const bad = !list.length || list.some((a) => isPrivateAddress(a.address));
    if (bad) return callback(new Error(`blocked address for ${hostname}`), '', 4);
    if ((options as { all?: boolean }).all) return (callback as unknown as (e: null, a: LookupAddress[]) => void)(null, list);
    callback(null, list[0].address, list[0].family);
  });
};

/** One GET with the connect-time address check; no redirects followed. */
function request(url: URL, signal: AbortSignal, ua = UA): Promise<Response> {
  return new Promise((resolve, reject) => {
    const mod = url.protocol === 'https:' ? https : http;
    const req = mod.request(
      url,
      {
        method: 'GET',
        lookup: safeLookup,
        signal,
        headers: { 'User-Agent': ua, Accept: 'text/html,application/xhtml+xml', 'Accept-Encoding': 'identity' },
      },
      (res) => {
        const headers = new Headers();
        for (const [k, v] of Object.entries(res.headers)) if (v != null) headers.set(k, Array.isArray(v) ? v.join(', ') : String(v));
        const status = res.statusCode ?? 0;
        const body = status === 204 || status === 304 ? null : (Readable.toWeb(res) as ReadableStream<Uint8Array>);
        resolve(new Response(body, { status: status < 200 || status > 599 ? 502 : status, headers }));
      },
    );
    req.on('error', reject);
    req.end();
  });
}

async function getText(url: string, ms: number): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    let current = url;
    for (let hop = 0; ; hop++) {
      const u = await assertPublicUrl(current); // early, readable refusal; connect time re-checks
      const res = await request(u, controller.signal);
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        await res.body?.cancel().catch(() => {});
        if (!loc || hop >= MAX_REDIRECTS) return null;
        current = new URL(loc, current).toString(); // re-checked at the top of the loop
        continue;
      }
      if (!res.ok) {
        await res.body?.cancel().catch(() => {});
        return null;
      }
      const type = (res.headers.get('content-type') ?? '').toLowerCase();
      if (!/^(text\/|application\/(xhtml\+)?xml)/.test(type)) {
        await res.body?.cancel().catch(() => {});
        return null;
      }
      if (Number(res.headers.get('content-length') ?? 0) > MAX_BYTES) {
        await res.body?.cancel().catch(() => {});
        return null;
      }
      return await readCapped(res, MAX_BYTES);
    }
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Read a response body as text, stopping (and returning null) past maxBytes. */
async function readCapped(res: Response, maxBytes: number): Promise<string | null> {
  if (!res.body) return '';
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/** Resolve a news.google.com/rss/articles/... URL to the real publisher URL. */
async function resolveGoogleNewsUrl(gnUrl: string): Promise<string | null> {
  const html = await getText(gnUrl, 12000);
  if (!html) return null;
  const pick = (attr: string) => html.match(new RegExp(`${attr}="([^"]*)"`))?.[1];
  const sg = pick('data-n-a-sg');
  const ts = pick('data-n-a-ts');
  const id = pick('data-n-a-id');
  if (!sg || !ts || !id) return null;

  const inner = JSON.stringify([
    'garturlreq',
    [['X', 'X', ['X', 'X'], null, null, 1, 1, 'US:en', null, 1, null, null, null, null, null, 0, 1], 'en-US', 'US', 1, [2], 1, 0, null, 0, 0],
    id,
    Number(ts),
    sg,
  ]);
  const freq = JSON.stringify([[['Fbv4je', inner, null, '1']]]);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch('https://news.google.com/_/DotsSplashUi/data/batchexecute', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
        'User-Agent': UA,
      },
      body: new URLSearchParams({ 'f.req': freq }).toString(),
    });
    if (!res.ok) return null;
    const raw = await res.text();
    const urls = raw.match(/https?:\/\/[^\\"\s]+/g) ?? [];
    const real = urls.find((u) => !u.includes('google.com') && !u.includes('gstatic'));
    return real ?? null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// Says what it is (as the feed adapters do): a site that turns automated
// requests away is then simply not offered in the popup.
const PROBE_UA = 'worldmonitor/1.0 (open-source news dashboard)';

/**
 * Response headers of a page after redirects (body not read), through the same
 * SSRF guard as article fetches. Google News links are resolved to the
 * publisher's page first. Null when nothing answered.
 */
export async function probeHeaders(raw: string, ms: number): Promise<{ url: string; ok: boolean; headers: Headers } | null> {
  const start = /^https?:\/\/news\.google\.com\//.test(raw) ? await resolveGoogleNewsUrl(raw) : raw;
  if (!start) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    let current = start;
    for (let hop = 0; ; hop++) {
      const u = await assertPublicUrl(current);
      const res = await request(u, controller.signal, PROBE_UA);
      await res.body?.cancel().catch(() => {});
      const loc = res.status >= 300 && res.status < 400 ? res.headers.get('location') : null;
      if (!loc) return { url: u.href, ok: res.ok, headers: res.headers };
      if (hop >= MAX_REDIRECTS) return null;
      current = new URL(loc, current).toString();
    }
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Resolve → fetch → extract the article body as plain text (truncated). Null on failure. */
export async function fetchArticleText(gnUrl: string): Promise<string | null> {
  if (!gnUrl) return null;
  try {
    // Publisher-feed items already carry the real URL; only Google News links need resolving.
    const real = /^https?:\/\/news\.google\.com\//.test(gnUrl) ? await resolveGoogleNewsUrl(gnUrl) : gnUrl;
    if (!real) return null;
    const html = await getText(real, 12000);
    if (!html) return null;
    const article = await extractFromHtml(html, real);
    if (!article?.content) return null;
    const text = article.content
      .replace(/<[^>]+>/g, ' ')
      .replace(/&[a-z]+;/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (text.length < 400) return null; // too thin to be useful
    return text.slice(0, MAX_CHARS);
  } catch {
    return null;
  }
}
