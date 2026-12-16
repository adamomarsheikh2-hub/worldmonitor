// Publisher RSS adapter: the fast-start news source. Each feed below is an
// official, keyless feed published by the outlet itself, so every item links
// straight to the publisher (no aggregator redirect).
//
// Addresses, terms, reliability and the feeds left out are listed in
// docs/providers/news-sources.md (checked 2026-12-16).
// Publishers offer these feeds for reading and linking: show headline and short
// summary only, always name the publisher and link to the original.
// No key, no documented rate limit: polled every 10 minutes.
import { withDeadline } from '../lib/deadline';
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
  { id: 'cbc-world', publisher: 'CBC News', url: 'https://www.cbc.ca/webfeed/rss/rss-world' },
  { id: 'france24', publisher: 'France 24', url: 'https://www.france24.com/en/rss' },
  { id: 'rfi', publisher: 'RFI', url: 'https://www.rfi.fr/en/rss' },
  { id: 'euronews', publisher: 'Euronews', url: 'https://www.euronews.com/rss?level=theme&name=news' },
  { id: 'yonhap', publisher: 'Yonhap', url: 'https://en.yna.co.kr/RSS/news.xml' },
  { id: 'kyiv-independent', publisher: 'Kyiv Independent', url: 'https://kyivindependent.com/news-archive/rss/' },
  { id: 'meduza', publisher: 'Meduza', url: 'https://meduza.io/rss/en/all' },
  { id: 'moscow-times', publisher: 'The Moscow Times', url: 'https://www.themoscowtimes.com/rss/news' },
  { id: 'middle-east-eye', publisher: 'Middle East Eye', url: 'https://www.middleeasteye.net/rss' },
  { id: 'premium-times', publisher: 'Premium Times', url: 'https://www.premiumtimesng.com/feed' },
  { id: 'ba-times', publisher: 'Buenos Aires Times', url: 'https://www.batimes.com.ar/feed' },
  { id: 'mercopress', publisher: 'MercoPress', url: 'https://en.mercopress.com/rss/' },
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

// Wire bookkeeping in front of a headline: "(LEAD)", "(2nd LD) ", "(URGENT)".
const WIRE_PREFIX = /^(?:\((?:URGENT|LEAD|\d+(?:st|nd|rd|th) LD|News Focus|Yonhap Feature)\)\s*)+/i;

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
      const title = clean(text(it.title)).replace(WIRE_PREFIX, '');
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
  const results = await Promise.allSettled(PUBLISHER_FEEDS.map((f) => withDeadline(fetchFeed(f, timeoutMs), timeoutMs + 5000, f.id)));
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
