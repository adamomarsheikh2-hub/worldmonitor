// Data for the in-page reader popup (src/components/Reader.tsx). The site runs
// fullscreen on a touchscreen without browser buttons, so links never leave it.
//
//   GET /api/reader?url=…   what we already hold about an article (the feed's own
//                           excerpt, our AI summary if one was written) and the
//                           other outlets filed under the same story. No fetch.
//   GET /api/frame?url=…    whether the page at that address lets other sites
//                           frame it, from its X-Frame-Options / CSP headers.
//
// Article text is never copied: only the excerpt the publisher's feed carries.
import type { Request, Response } from 'express';
import { getNews, publisherItems } from '../ingest';
import { events, type EventRow } from '../scoring/events';
import { probeHeaders } from '../providers/article';
import { cleanHeadline } from './breaking';
import { telegramPosts } from './telegram';

const MAX_URL = 2048;
const MAX_OUTLETS = 8;
const WINDOW_MS = 4 * 24 * 3600000;
const CLUSTERS_TTL = 3 * 60000;

export interface ReaderInfo {
  /** Text as the feed (or the Telegram post) carried it; null when it only sent a headline. */
  excerpt: string | null;
  /** Written by the LLM from the article text or the feed's summary. */
  ai: { text: string; model: string | null; basis: 'article' | 'feed-summary'; generatedMs: number } | null;
  /** Other publishers' headlines filed under the same story, newest first. */
  outlets: { title: string; url: string; source: string; publishedMs: number }[];
}

function webUrl(raw: unknown): string | null {
  if (typeof raw !== 'string' || raw.length > MAX_URL) return null;
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null;
  } catch {
    return null;
  }
}

// Which story each stored article belongs to, rebuilt at most every few minutes.
interface Clusters {
  at: number;
  byUrl: Map<string, string>;
  rows: Map<string, EventRow[]>;
}
let clusters: Clusters | null = null;
let building: Promise<Clusters> | null = null;
function clusterIndex(): Promise<Clusters> {
  if (clusters && Date.now() - clusters.at < CLUSTERS_TTL) return Promise.resolve(clusters);
  building ??= events()
    .since(Date.now() - WINDOW_MS)
    .then((list) => {
      const byUrl = new Map<string, string>();
      const rows = new Map<string, EventRow[]>();
      for (const r of list) {
        const url = webUrl(r.url);
        if (!url) continue;
        byUrl.set(url, r.clusterId);
        const g = rows.get(r.clusterId);
        if (g) g.push(r);
        else rows.set(r.clusterId, [r]);
      }
      return (clusters = { at: Date.now(), byUrl, rows });
    })
    .finally(() => {
      building = null;
    });
  return building;
}

async function otherOutlets(url: string): Promise<ReaderInfo['outlets']> {
  const { byUrl, rows } = await clusterIndex();
  const id = byUrl.get(url);
  if (!id) return [];
  const all = rows.get(id) ?? [];
  const own = all.find((r) => webUrl(r.url) === url)?.source.toLowerCase();
  const seen = new Set(own ? [own] : []);
  const out: ReaderInfo['outlets'] = [];
  for (const r of [...all].sort((a, b) => b.ts - a.ts)) {
    const link = webUrl(r.url);
    const source = r.source.toLowerCase();
    if (!link || link === url || seen.has(source)) continue;
    seen.add(source);
    out.push({ title: cleanHeadline(r.title, r.source), url: link, source: r.source, publishedMs: r.ts });
    if (out.length >= MAX_OUTLETS) break;
  }
  return out;
}

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export async function readerInfo(url: string): Promise<ReaderInfo> {
  const same = (u?: string | null) => !!u && webUrl(u) === url;
  const news = getNews().items.find((n) => same(n.url));
  const pub = publisherItems().find((n) => same(n.url));
  const post = news || pub ? undefined : telegramPosts({ limit: 5000 }).find((p) => same(p.url));
  const title = news?.headline ?? pub?.headline ?? post?.title ?? '';
  const raw = (pub?.feedSummary ?? news?.feedSummary ?? post?.text ?? '').trim();
  // Many feeds repeat the headline as the "summary": that is not an excerpt.
  const excerpt = raw && norm(raw) !== norm(title) ? raw : null;
  const ai =
    news?.ai && news.summary.trim()
      ? { text: news.summary, model: news.ai.model, basis: news.ai.basis, generatedMs: news.ai.generatedMs }
      : null;
  return { excerpt, ai, outlets: await otherOutlets(url).catch(() => []) };
}

// ---- framing check ------------------------------------------------------------

export interface FrameInfo {
  /** yes / no as the page's own headers say; unknown when the site didn't answer us. */
  frame: 'yes' | 'no' | 'unknown';
  /** Address after redirects (Google News links lead to the publisher's own page). */
  url: string;
}

/** Does this frame-ancestors source expression cover our origin? */
function covers(src: string, origin: URL): boolean {
  const s = src.toLowerCase();
  if (s === '*') return true;
  if (/^[a-z][a-z0-9+.-]*:$/.test(s)) return s === origin.protocol;
  const m = s.match(/^(?:([a-z][a-z0-9+.-]*):\/\/)?([^/:]+)(?::(\d+|\*))?/);
  if (!m) return false;
  const [, scheme, host, port] = m;
  if (scheme && `${scheme}:` !== origin.protocol) return false;
  if (port && port !== '*' && port !== (origin.port || (origin.protocol === 'https:' ? '443' : '80'))) return false;
  return host.startsWith('*.') ? origin.hostname.endsWith(host.slice(1)) : host === origin.hostname;
}

export function framingAllowed(headers: Headers, origin: URL): boolean {
  // Several CSP headers arrive joined by commas; every policy must allow us.
  const ancestors = (headers.get('content-security-policy') ?? '')
    .split(',')
    .flatMap((p) => p.split(';'))
    .map((d) => d.trim().split(/\s+/))
    .filter((d) => d[0]?.toLowerCase() === 'frame-ancestors');
  // frame-ancestors, when present, replaces X-Frame-Options.
  if (ancestors.length) return ancestors.every((d) => d.slice(1).some((s) => covers(s, origin)));
  const xfo = (headers.get('x-frame-options') ?? '').toLowerCase();
  return !/deny|sameorigin/.test(xfo);
}

const TTL_OK = 6 * 3600000;
const TTL_UNKNOWN = 10 * 60000;
const CACHE_MAX = 2000;
const MAX_INFLIGHT = 8;
const cache = new Map<string, { at: number; ttl: number; d: FrameInfo }>();
const inflight = new Map<string, Promise<FrameInfo>>();

export async function frameInfo(url: string, origin: URL): Promise<FrameInfo> {
  const key = `${origin.origin} ${url}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < hit.ttl) return hit.d;
  const running = inflight.get(key);
  if (running) return running;
  if (inflight.size >= MAX_INFLIGHT) return { frame: 'unknown', url };
  const p = probeHeaders(url, 10000)
    .then((r): FrameInfo => {
      if (!r) return { frame: 'unknown', url };
      const final = new URL(r.url);
      if (!r.ok) return { frame: 'unknown', url: final.href };
      // An http page can't load inside an https one, and never frame ourselves.
      const usable = !(origin.protocol === 'https:' && final.protocol !== 'https:') && final.host !== origin.host;
      return { frame: usable && framingAllowed(r.headers, origin) ? 'yes' : 'no', url: final.href };
    })
    .catch((): FrameInfo => ({ frame: 'unknown', url }))
    .then((d) => {
      cache.delete(key);
      cache.set(key, { at: Date.now(), ttl: d.frame === 'unknown' ? TTL_UNKNOWN : TTL_OK, d });
      if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value!);
      return d;
    })
    .finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

// The check fetches an address the visitor names: cap how often.
const PER_MINUTE = 40;
const hits = new Map<string, { from: number; n: number }>();
function limited(ip: string): boolean {
  const now = Date.now();
  const h = hits.get(ip);
  if (h && now - h.from < 60000) return ++h.n > PER_MINUTE;
  hits.set(ip, { from: now, n: 1 });
  if (hits.size > 5000) for (const [k, v] of hits) if (now - v.from >= 60000) hits.delete(k);
  return false;
}

export async function readerRoute(req: Request, res: Response): Promise<void> {
  const url = webUrl(req.query.url);
  if (!url) {
    res.status(400).json({ error: 'bad url' });
    return;
  }
  try {
    res.json(await readerInfo(url));
  } catch (err) {
    console.error('[reader] lookup failed', (err as Error).message);
    res.status(500).json({ error: 'lookup failed' });
  }
}

export async function frameRoute(req: Request, res: Response): Promise<void> {
  const url = webUrl(req.query.url);
  if (!url) {
    res.status(400).json({ error: 'bad url' });
    return;
  }
  if (limited(req.ip ?? '')) {
    res.json({ frame: 'unknown', url } satisfies FrameInfo);
    return;
  }
  let origin: URL;
  try {
    // Railway ends TLS at its proxy; req.protocol follows X-Forwarded-Proto (trust proxy).
    origin = new URL(`${req.protocol}://${req.get('host')}`);
  } catch {
    res.status(400).json({ error: 'bad host' });
    return;
  }
  res.json(await frameInfo(url, origin));
}
