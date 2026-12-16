// Google News RSS provider (keyless). Returns headline + source + link + date.
import { XMLParser } from 'fast-xml-parser';
import type { RawArticle } from '../types';
import { classify } from '../world/threat';
import { withDeadline } from '../lib/deadline';
import { isOffTopic } from '../world/newsfilter';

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

/**
 * Tidy a publisher name as Google News gives it: "https://www.lvivherald.com/"
 * → "lvivherald.com", "Crude Oil Prices Today | OilPrice.com" → "OilPrice.com",
 * "ABC News - Breaking News, Latest News and Videos" → "ABC News",
 * "Channel 4 News | Substack" → "Channel 4 News", "Fana News -" → "Fana News".
 */
export function cleanSource(name: string): string {
  let s = name.replace(/\s+/g, ' ').trim();
  if (!s) return s;
  // A bare URL or host name: keep the host.
  if (/^(?:https?:\/\/|www\.)/i.test(s) || /^[\w.-]+\.[a-z]{2,}\/?$/i.test(s)) {
    s = s.replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/[/?#].*$/, '');
    return s;
  }
  s = s.replace(/\s*[|–—-]\s*$/, '').trim(); // trailing separator ("Fana News -")
  const parts = s.split(/\s+[|–—-]\s+|\s*\|\s*/).map((p) => p.trim()).filter(Boolean);
  if (parts.length > 1) {
    // Prefer the part that is the outlet's domain-style brand, else the first part.
    const domain = parts.filter((p) => /^[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}$/i.test(p));
    s = domain.length === 1 ? domain[0] : parts[0];
  }
  return s.replace(/^www\./i, '');
}

/** Google News appends " - Publisher" to titles; split it off for a clean headline. */
function splitTitle(rawTitle: string, sourceEl: string): { headline: string; source: string } {
  const idx = rawTitle.lastIndexOf(' - ');
  if (idx > 0) {
    const tail = rawTitle.slice(idx + 3).trim();
    return { headline: rawTitle.slice(0, idx).trim(), source: cleanSource(sourceEl || tail) };
  }
  return { headline: rawTitle.trim(), source: cleanSource(sourceEl) || 'Google News' };
}

// Search results that are not news for a country monitor: betting/odds,
// esports, sport squads and kit leaks, cruise/travel ads, food and lifestyle.
const JUNK_TITLE = new RegExp(
  [
    'fanduel', 'draftkings', 'betmgm', 'caesars sportsbook', 'sportsbook', 'betting odds', 'odds,? (?:picks|predictions?)',
    'picks (?:and|&) predictions?', 'prediction,? odds', 'promo code', 'bonus code', 'parlay', 'point spread', 'over/under',
    'e-?sports', 'valorant', 'league of legends', 'counter-strike', 'dota ?2', 'fortnite',
    'kit leak', 'kits? leaked', '(?:home|away|third) kit', 'new kit', '(?:jersey|shirt|jacket|kit)s? leak', '(?:jersey|shirt|jacket) leaked',
    '(?:19|20)\\d{2}(?:[/-]\\d{2,4})? squad\\b', 'stats (?:&|and) snaps',
    'squad list', 'squad (?:announced|named|revealed)', 'names? (?:\\d+-man |final |provisional )?squad', 'starting (?:xi|lineup)',
    'predicted line-?up', 'confirmed line-?up', 'call-?ups? for', 'match preview', 'live score', 'how to watch', 'live stream',
    'cruises?\\b.*\\b(?:deal|deals|itinerar|book|from \\$|best|guide|sale|holiday|vacation|getaway)', 'shore excursion',
    'horoscope', 'lottery results', 'lotto results', 'powerball',
  ].join('|'),
  'i',
);
// Food / travel filler: junk unless the headline is hard news ("restaurant owner shot").
const LIFESTYLE = /restaurant|wagyu|lobster|brunch|cocktail|recipe|michelin|where to eat|things to do|best places to|travel guide|food festival/i;
const JUNK_SOURCE = /karlobag|sportsbook|oddschecker|covers\.com|action network|bleacher report|sportskeeda|dotesports|esports/i;

/** True for Google News results that are ads, betting, lifestyle filler, sport, entertainment or history. */
export function isJunkHeadline(title: string, source = ''): boolean {
  if (JUNK_TITLE.test(title) || JUNK_SOURCE.test(source) || isOffTopic(title, source)) return true;
  return LIFESTYLE.test(title) && classify(title).length === 0;
}

// Shared politeness limit for every Google News caller (WFVI ingest, threat
// sweep, dossiers, markets, cyber): at most MAX_CONCURRENT requests in flight
// and at least GAP_MS between request starts (~2.5 requests/second overall).
const MAX_CONCURRENT = 4;
const GAP_MS = 400;
let active = 0;
let nextStart = 0;
const waiting: (() => void)[] = [];

async function acquire(): Promise<void> {
  // A freed slot is handed straight to the next waiter, so `active` never exceeds the cap.
  if (active < MAX_CONCURRENT) active += 1;
  else await new Promise<void>((r) => waiting.push(r));
  const now = Date.now();
  const wait = Math.max(0, nextStart - now);
  nextStart = Math.max(now, nextStart) + GAP_MS;
  if (wait) await new Promise((r) => setTimeout(r, wait));
}

function release(): void {
  const next = waiting.shift();
  if (next) next();
  else active -= 1;
}

/** Fetch and parse a Google News RSS query into raw articles ([] on any failure). */
export async function fetchNews(query: string, windowDays = 7): Promise<RawArticle[]> {
  return fetchNewsStrict(query, windowDays).catch(() => []);
}

/** Like fetchNews, but an HTTP error (429…) or network failure throws, so the
 *  caller can keep its previous data instead of treating it as "no news". */
export async function fetchNewsStrict(query: string, windowDays = 7): Promise<RawArticle[]> {
  await acquire();
  try {
    // Hard limit on top of the abort timer: a hung download must give its slot back.
    return await withDeadline(fetchNewsNow(query, windowDays), 25_000, 'Google News');
  } finally {
    release();
  }
}

async function fetchNewsNow(query: string, windowDays: number): Promise<RawArticle[]> {
  const q = encodeURIComponent(`${query} when:${windowDays}d`);
  const url = `https://news.google.com/rss/search?q=${q}&hl=en-US&gl=US&ceid=US:en`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'Mozilla/5.0 (AsteriaSentinel/1.0)' },
    });
    if (!res.ok) throw new Error(`Google News HTTP ${res.status}`);
    const xml = await res.text();
    const parsed = parser.parse(xml) as { rss?: { channel?: { item?: RssItem | RssItem[] } } };
    const rawItems = parsed?.rss?.channel?.item;
    if (!rawItems) return [];
    const items = Array.isArray(rawItems) ? rawItems : [rawItems];
    const retrievedMs = Date.now();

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
          retrievedMs,
          provider: 'google-news-rss',
        };
      })
      .filter((a): a is RawArticle => a !== null);
  } finally {
    clearTimeout(timer);
  }
}
