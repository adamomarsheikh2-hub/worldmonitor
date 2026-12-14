// Unified live feed for the news terminal: Telegram channel posts merged with
// official publisher RSS items and the Google News headlines from the
// all-country sweep, newest first.
import { createHash } from 'node:crypto';
import { BY_ISO3, TRACKED } from './countryIndex';
import { tagCountries } from './geotag';
import { pulseFor } from './sweep';
import { telegramPosts } from './telegram';
import { classify, type ThreatCategory } from './threat';
import { publisherItems } from '../ingest';

export interface FeedItem {
  id: string;
  kind: 'telegram' | 'news';
  source: string;
  sourceNote?: string;
  url: string;
  title: string;
  text?: string;
  publishedMs: number;
  countries: string[];
  categories: ThreatCategory[];
}

const hash = (s: string) => createHash('sha1').update(s).digest('hex').slice(0, 12);

function newsItems(iso3?: string): FeedItem[] {
  const isos = iso3 ? [iso3] : TRACKED.map((c) => c.iso3);
  const out: FeedItem[] = [];
  for (const iso of isos) {
    const p = pulseFor(iso);
    if (!p) continue;
    for (const h of p.headlines) {
      const tagged = tagCountries(h.title);
      out.push({
        id: `gn:${hash(h.url || h.title)}`,
        kind: 'news',
        source: h.source,
        url: h.url,
        title: h.title,
        publishedMs: h.publishedMs,
        countries: [iso, ...tagged.filter((t) => t !== iso)].slice(0, 4),
        categories: h.categories,
      });
    }
  }
  return out;
}

function publisherFeedItems(iso3?: string): FeedItem[] {
  const out: FeedItem[] = [];
  for (const n of publisherItems()) {
    if (!n.url) continue;
    const text = `${n.headline} ${n.feedSummary ?? ''}`;
    const countries = tagCountries(text);
    if (iso3 && !countries.includes(iso3)) continue;
    out.push({
      id: `rss:${hash(n.url)}`,
      kind: 'news',
      source: n.source,
      url: n.url,
      title: n.headline,
      text: n.feedSummary,
      publishedMs: n.publishedMs ?? Date.now(),
      countries,
      categories: classify(text),
    });
  }
  return out;
}

export interface FeedQuery {
  iso3?: string;
  kind?: 'all' | 'telegram' | 'news';
  category?: ThreatCategory | 'flagged';
  q?: string;
  limit?: number;
  sinceMs?: number;
}

export function feed(query: FeedQuery = {}): FeedItem[] {
  const iso3 = query.iso3 && BY_ISO3[query.iso3] ? query.iso3 : undefined;
  let items: FeedItem[] = [];
  if (query.kind !== 'news') items.push(...telegramPosts({ iso3, limit: 400 }));
  if (query.kind !== 'telegram') items.push(...publisherFeedItems(iso3), ...newsItems(iso3));

  if (query.sinceMs) items = items.filter((i) => i.publishedMs >= query.sinceMs!);
  if (query.category === 'flagged') items = items.filter((i) => i.categories.length > 0);
  else if (query.category) items = items.filter((i) => i.categories.includes(query.category as ThreatCategory));
  if (query.q) {
    const q = query.q.toLowerCase();
    items = items.filter((i) => `${i.title} ${i.text ?? ''} ${i.source}`.toLowerCase().includes(q));
  }

  // The same story appears under several countries / outlets: keep the first.
  const seen = new Set<string>();
  return items
    .sort((a, b) => b.publishedMs - a.publishedMs)
    .filter((i) => {
      // Unicode-aware key: an ASCII-only key is empty for Arabic, Cyrillic or
      // CJK titles, which would make every such item a "duplicate" of the first.
      const k = `t:${i.title.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N} ]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 80)}`;
      if ((k !== 't:' && seen.has(k)) || seen.has(i.id)) return false;
      if (k !== 't:') seen.add(k);
      seen.add(i.id);
      return true;
    })
    .slice(0, Math.min(query.limit ?? 150, 400));
}
