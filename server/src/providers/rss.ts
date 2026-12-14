// Publisher RSS adapter: the fast-start news source. Each feed below is an
// official, keyless feed published by the outlet itself, so every item links
// straight to the publisher (no aggregator redirect).
//
// Source notes (checked 2026-12-13, single request each from a desktop client):
//   BBC News — World        https://feeds.bbci.co.uk/news/world/rss.xml       ~0.19s
//   Al Jazeera — All        https://www.aljazeera.com/xml/rss/all.xml          ~0.07s
//   UN News — All           https://news.un.org/feed/subscribe/en/news/all/rss.xml ~0.18s
//   DW — World (RDF)        https://rss.dw.com/rdf/rss-en-world                ~0.20s
//   The Guardian — World    https://www.theguardian.com/world/rss              ~0.16s
// Terms: publishers offer these feeds for reading/linking. Show headline + short
// summary only, always attribute the publisher and link back to the original.
// No key, no documented rate limit: we poll every 10 minutes.
import { XMLParser } from 'fast-xml-parser';
import { decodeHTML } from 'entities';
import { parseUtc } from '../lib/time';

export interface FeedDef {
  id: string;
  publisher: string;
  url: string;
}

export const PUBLISHER_FEEDS: FeedDef[] = [
  { id: 'bbc-world', publisher: 'BBC News', url: 'https://feeds.bbci.co.uk/news/world/rss.xml' },
  { id: 'aljazeera', publisher: 'Al Jazeera', url: 'https://www.aljazeera.com/xml/rss/all.xml' },
  { id: 'un-news', publisher: 'UN News', url: 'https://news.un.org/feed/subscribe/en/news/all/rss.xml' },
  { id: 'dw-world', publisher: 'DW', url: 'https://rss.dw.com/rdf/rss-en-world' },
  { id: 'guardian-world', publisher: 'The Guardian', url: 'https://www.theguardian.com/world/rss' },
];

/** One item as retrieved, with its provenance. */
export interface PublisherItem {
  title: string;
  /** Feed-provided summary (plain text, may be empty). */
  summary: string;
  url: string;
  publisher: string;
  /** Adapter + feed id, e.g. "rss:bbc-world". */
  provider: string;
  publishedMs: number;
  retrievedMs: number;
}

// Entities are decoded by clean() below: some feeds (e.g. The Guardian) carry more
// entities than the parser's built-in expansion limit allows.
const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_', textNodeName: '#text', processEntities: false });

const text = (v: unknown): string => {
  if (v == null) return '';
  if (typeof v === 'string' || typeof v === 'number') return String(v);
  if (typeof v === 'object' && '#text' in (v as Record<string, unknown>)) return String((v as Record<string, unknown>)['#text']);
  return '';
};

// Decode first (some feeds entity-encode their HTML), strip tags, then decode
// once more for any entities that were inside the markup.
const clean = (html: string): string =>
  decodeHTML(decodeHTML(html).replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();

async function fetchFeed(feed: FeedDef, timeoutMs: number): Promise<PublisherItem[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(feed.url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'worldmonitor/1.0 (open-source news dashboard)', Accept: 'application/rss+xml, application/xml, text/xml' },
    });
    if (!res.ok) throw new Error(`http ${res.status}`);
    const xml = parser.parse(await res.text()) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    // RSS 2.0 keeps items under rss.channel.item; RSS 1.0 (RDF, e.g. DW) under rdf:RDF.item.
    const raw = xml?.rss?.channel?.item ?? xml?.['rdf:RDF']?.item ?? [];
    const list = (Array.isArray(raw) ? raw : [raw]) as Record<string, unknown>[];
    const retrievedMs = Date.now();
    const out: PublisherItem[] = [];
    for (const it of list) {
      const title = clean(text(it.title));
      const url = decodeHTML(text(it.link) || text((it as Record<string, unknown>)['@_rdf:about'])).trim();
      if (!title || !url) continue;
      const when = text(it.pubDate) || text(it['dc:date']);
      const publishedMs = parseUtc(when);
      out.push({
        title,
        summary: clean(text(it.description)).slice(0, 1200),
        url,
        publisher: feed.publisher,
        provider: `rss:${feed.id}`,
        publishedMs: Number.isFinite(publishedMs) ? publishedMs : retrievedMs,
        retrievedMs,
      });
    }
    return out;
  } finally {
    clearTimeout(timer);
  }
}

const status = new Map<string, { ok: boolean; lastOk: number | null; count: number; error?: string }>();
// Last good items per feed: one timeout must not drop a publisher's stories
// until the next successful poll, so they are reused for up to KEEP_MS.
const lastGood = new Map<string, { at: number; items: PublisherItem[] }>();
const KEEP_MS = 3 * 3600 * 1000;

/** Fetch every publisher feed in parallel; a failing feed never blocks the others. */
export async function fetchPublisherFeeds(timeoutMs = 8000): Promise<PublisherItem[]> {
  const results = await Promise.allSettled(PUBLISHER_FEEDS.map((f) => fetchFeed(f, timeoutMs)));
  const items: PublisherItem[] = [];
  results.forEach((r, i) => {
    const f = PUBLISHER_FEEDS[i];
    if (r.status === 'fulfilled') {
      items.push(...r.value);
      status.set(f.id, { ok: r.value.length > 0, lastOk: Date.now(), count: r.value.length });
      if (r.value.length) lastGood.set(f.id, { at: Date.now(), items: r.value });
    } else {
      const keep = lastGood.get(f.id);
      if (keep && Date.now() - keep.at < KEEP_MS) items.push(...keep.items);
      const prev = status.get(f.id);
      status.set(f.id, { ok: false, lastOk: prev?.lastOk ?? null, count: 0, error: String((r.reason as Error)?.message ?? r.reason) });
    }
  });
  return items;
}

export function publisherFeedStatus() {
  return PUBLISHER_FEEDS.map((f) => ({ id: f.id, publisher: f.publisher, url: f.url, ...(status.get(f.id) ?? { ok: false, lastOk: null, count: 0 }) }));
}
