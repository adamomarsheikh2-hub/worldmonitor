// Best-effort article-body extraction. Google News gives redirect URLs, so we
// resolve them to the publisher URL (via Google's batchexecute endpoint), fetch
// the page, and readability-extract the main text. Any failure (paywall, bot
// block, JS-only page) returns null and the caller falls back to headline-only.
import { extractFromHtml } from '@extractus/article-extractor';

const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36';
const MAX_CHARS = 6000;

async function getText(url: string, ms: number): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml' },
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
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
