// Google News RSS provider (keyless). Returns headline + source + link + date.
import { XMLParser } from 'fast-xml-parser';
import type { RawArticle } from '../types';

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_' });

interface RssItem {
  title?: string;
  link?: string;
  pubDate?: string;
  source?: string | { '#text'?: string; '@_url'?: string };
}

function textOf(v: string | { '#text'?: string } | undefined): string {
  if (!v) return '';
  return typeof v === 'string' ? v : (v['#text'] ?? '');
}

/** Google News appends " - Publisher" to titles; split it off for a clean headline. */
function splitTitle(rawTitle: string, sourceEl: string): { headline: string; source: string } {
  const idx = rawTitle.lastIndexOf(' - ');
  if (idx > 0) {
    const tail = rawTitle.slice(idx + 3).trim();
    return { headline: rawTitle.slice(0, idx).trim(), source: sourceEl || tail };
  }
  return { headline: rawTitle.trim(), source: sourceEl || 'Google News' };
}

/** Fetch and parse a Google News RSS query into raw articles. */
export async function fetchNews(query: string, windowDays = 7): Promise<RawArticle[]> {
  const q = encodeURIComponent(`${query} when:${windowDays}d`);
  const url = `https://news.google.com/rss/search?q=${q}&hl=en-US&gl=US&ceid=US:en`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'Mozilla/5.0 (AsteriaSentinel/1.0)' },
    });
    if (!res.ok) return [];
    const xml = await res.text();
    const parsed = parser.parse(xml) as { rss?: { channel?: { item?: RssItem | RssItem[] } } };
    const rawItems = parsed?.rss?.channel?.item;
    if (!rawItems) return [];
    const items = Array.isArray(rawItems) ? rawItems : [rawItems];

    return items
      .map((it): RawArticle | null => {
        const rawTitle = textOf(it.title);
        if (!rawTitle) return null;
        const sourceEl = textOf(it.source);
        const { headline, source } = splitTitle(rawTitle, sourceEl);
        const publishedMs = it.pubDate ? Date.parse(it.pubDate) : Date.now();
        return {
          title: headline,
          source,
          url: typeof it.link === 'string' ? it.link : '',
          publishedMs: Number.isFinite(publishedMs) ? publishedMs : Date.now(),
        };
      })
      .filter((a): a is RawArticle => a !== null);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}
