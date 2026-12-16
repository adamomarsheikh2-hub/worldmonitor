// Unified live feed for the news terminal: official publisher RSS items, the
// Google News headlines of the all-country sweep and public Telegram channels,
// newest first.
//
// Balance: Telegram posts arrive far faster than articles, so a plain "newest
// first" list was one channel talking (148 of 150 items on 2026-12-16). The list
// is filled newest first under shares per source (by tier, newsSources.ts), for
// state media together and for Telegram together; a source's repeated quotes from
// one speaker count at most twice. Sport, entertainment and history are left out
// (newsfilter.ts). `countries` is where an item happens, `mentioned` the
// countries only named in it (place.ts).
import { createHash } from 'node:crypto';
import { BY_ISO3, TRACKED } from './countryIndex';
import { placeOf, speakerPrefix, type Place } from './place';
import { pulseFor } from './sweep';
import { telegramPosts } from './telegram';
import { classify, type ThreatCategory } from './threat';
import { isOffTopic } from './newsfilter';
import { isStateMedia, noteDe, sourceInfo, sourceRank, sourceTier, type Tier } from './newsSources';
import { actorsOf } from '../scoring/attribution';
import { isAggregated, sameStory, titleTokens } from '../lib/dedupe';
import { publisherItems } from '../ingest';

export interface FeedItem {
  id: string;
  kind: 'telegram' | 'news';
  source: string;
  /** Who runs the outlet, in English and German. */
  sourceNote?: string;
  sourceNoteDe?: string;
  /** 1 wires and public broadcasters … 4 state media and aggregators. */
  tier: Tier;
  /** Run by a government, army or state broadcaster. */
  state?: boolean;
  url: string;
  title: string;
  text?: string;
  publishedMs: number;
  /** Where it happens, the lead country first. */
  countries: string[];
  /** Countries only named in it: an attacker, a comparison, a nationality. */
  mentioned?: string[];
  categories: ThreatCategory[];
}

// Google News also lists social-media posts; nobody there is an outlet.
const SOCIAL = /^(?:facebook|instagram|tiktok|youtube|twitter|x\.com|reddit|linkedin|threads)/i;
const hash = (s: string) => createHash('sha1').update(s).digest('hex').slice(0, 12);
const HOUR = 3600000;

// Reading a headline takes about 200 patterns; the same few thousand headlines
// are asked for on every request, so the reading is kept.
interface Reading {
  place: Place;
  actors: string[];
  off: boolean;
}
const readings = new Map<string, Reading>();
function read(title: string, source: string, body = '', iso3?: string): Reading {
  const k = `${iso3 ?? ''}|${source}|${title}|${body.length}`;
  let r = readings.get(k);
  if (!r) {
    if (readings.size > 20000) readings.clear();
    r = { place: placeOf(title, body, iso3), actors: actorsOf(title), off: isOffTopic(title, source) };
    readings.set(k, r);
  }
  return r;
}

const labels = (source: string) => ({ tier: sourceTier(source), state: isStateMedia(source) || undefined, sourceNote: sourceInfo(source)?.note, sourceNoteDe: noteDe(sourceInfo(source)?.note) });

function newsItems(iso3?: string): FeedItem[] {
  const isos = iso3 ? [iso3] : TRACKED.map((c) => c.iso3);
  const out: FeedItem[] = [];
  for (const iso of isos) {
    const p = pulseFor(iso);
    if (!p) continue;
    for (const h of p.headlines) {
      // The world view takes flagged stories and listed outlets; an unlisted
      // outlet's everyday item ("bank opens branch") belongs on its country's page.
      if (!iso3 && !h.categories.length && sourceRank(h.source) < 3) continue;
      if (SOCIAL.test(h.source)) continue;
      const r = read(h.title, h.source, '', iso);
      if (r.off) continue;
      out.push({
        id: `gn:${hash(h.url || h.title)}`,
        kind: 'news',
        source: h.source,
        ...labels(h.source),
        url: h.url,
        title: h.title,
        publishedMs: h.publishedMs,
        countries: r.place.countries,
        mentioned: r.place.mentioned,
        categories: h.categories,
      });
    }
  }
  return out;
}

const about = (iso3: string, countries: string[], actors: string[]) => countries.includes(iso3) || actors.includes(iso3);

function publisherFeedItems(iso3?: string): FeedItem[] {
  const out: FeedItem[] = [];
  for (const n of publisherItems()) {
    if (!n.url) continue;
    const r = read(n.headline, n.source, n.feedSummary ?? '');
    if (r.off || (iso3 && !about(iso3, r.place.countries, r.actors))) continue;
    out.push({
      id: `rss:${hash(n.url)}`,
      kind: 'news',
      source: n.source,
      ...labels(n.source),
      url: n.url,
      title: n.headline,
      text: n.feedSummary,
      publishedMs: n.publishedMs ?? Date.now(),
      countries: r.place.countries,
      mentioned: r.place.mentioned,
      categories: classify(n.headline, n.feedSummary ?? ''),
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

// Largest share of the list one source may take, by tier.
const SHARE: Record<Tier, number> = { 1: 0.1, 2: 0.08, 3: 0.06, 4: 0.04 };
const STATE_SHARE = 0.12; // all state media and government channels together
const TELEGRAM_SHARE = 0.4; // all channels together, when articles are available too
const WORLD_MAX_AGE = 72 * HOUR;
const SPEAKER_MAX = 2; // "Lula: …", "Lula: …", "Lula: …" from one source
const BURST = { windowMs: 2 * HOUR, max: 4 }; // one source's posts in a row

/** One outlet's site, feed and Telegram channel share one allowance. */
const voice = (source: string) => sourceInfo(source)?.name ?? source.toLowerCase();

function balance(sorted: FeedItem[], limit: number, mixed: boolean): FeedItem[] {
  const picked: FeedItem[] = [];
  const tokens: Set<string>[] = [];
  const left: FeedItem[] = [];
  const per = new Map<string, number>();
  const speakers = new Map<string, number>();
  const bursts = new Map<string, number>();
  let state = 0;
  let telegram = 0;
  const bump = (m: Map<string, number>, k: string, d = 1) => m.set(k, (m.get(k) ?? 0) + d);
  const capOf = (i: FeedItem, factor: number) => Math.max(3, Math.ceil(limit * SHARE[i.tier] * factor));

  const tryAdd = (i: FeedItem, factor: number): 'added' | 'duplicate' | 'full' => {
    const tk = titleTokens(i.title);
    const dup = picked.findIndex((p, n) => Math.abs(p.publishedMs - i.publishedMs) < 36 * HOUR && sameStory(tokens[n], tk));
    if (dup >= 0) {
      // The same story: the more trusted outlet's copy is the one shown.
      const old = picked[dup];
      const better = sourceRank(i.source) > sourceRank(old.source) && !isAggregated(i.source, i.title) && (per.get(voice(i.source)) ?? 0) < capOf(i, factor);
      if (better) {
        bump(per, voice(old.source), -1);
        bump(per, voice(i.source));
        state += Number(!!i.state) - Number(!!old.state);
        telegram += Number(i.kind === 'telegram') - Number(old.kind === 'telegram');
        picked[dup] = i;
        tokens[dup] = tk;
      }
      return 'duplicate';
    }
    const v = voice(i.source);
    const cut = speakerPrefix(i.title);
    const sp = cut ? `${v}|${i.title.slice(0, cut).split(/\s+(?:on|to|about)\s+|:/)[0]}` : '';
    const burst = `${v}|${Math.floor(i.publishedMs / BURST.windowMs)}`;
    if ((per.get(v) ?? 0) >= capOf(i, factor)) return 'full';
    if (i.state && state >= limit * STATE_SHARE) return 'full';
    if (mixed && i.kind === 'telegram' && telegram >= limit * TELEGRAM_SHARE * factor) return 'full';
    if (sp && (speakers.get(sp) ?? 0) >= SPEAKER_MAX) return 'full';
    if (factor === 1 && (bursts.get(burst) ?? 0) >= BURST.max) return 'full';
    bump(per, v);
    bump(bursts, burst);
    if (sp) bump(speakers, sp);
    if (i.state) state += 1;
    if (i.kind === 'telegram') telegram += 1;
    picked.push(i);
    tokens.push(tk);
    return 'added';
  };
  for (const i of sorted) {
    if (picked.length >= limit) break;
    if (tryAdd(i, 1) === 'full') left.push(i);
  }
  // Too few different sources to fill the list: half again as much from each.
  for (const i of left) {
    if (picked.length >= limit) break;
    tryAdd(i, 1.5);
  }
  return picked.sort((a, b) => b.publishedMs - a.publishedMs);
}

export function feed(query: FeedQuery = {}): FeedItem[] {
  const iso3 = query.iso3 && BY_ISO3[query.iso3] ? query.iso3 : undefined;
  const limit = Math.min(query.limit ?? 150, 400);
  let items: FeedItem[] = [];
  if (query.kind !== 'news') {
    for (const p of telegramPosts({ iso3, limit: 2000 })) items.push({ ...p, ...labels(p.source), sourceNote: p.sourceNote });
  }
  if (query.kind !== 'telegram') items.push(...publisherFeedItems(iso3), ...newsItems(iso3));

  const now = Date.now();
  if (query.sinceMs) items = items.filter((i) => i.publishedMs >= query.sinceMs!);
  else if (!iso3 && !query.q) items = items.filter((i) => now - i.publishedMs <= WORLD_MAX_AGE);
  if (query.category === 'flagged') items = items.filter((i) => i.categories.length > 0);
  else if (query.category) items = items.filter((i) => i.categories.includes(query.category as ThreatCategory));
  if (query.q) {
    const q = query.q.toLowerCase();
    items = items.filter((i) => `${i.title} ${i.text ?? ''} ${i.source}`.toLowerCase().includes(q));
  }

  // The same item arrives under several countries: keep the first.
  const seen = new Set<string>();
  const unique = items
    .sort((a, b) => b.publishedMs - a.publishedMs)
    .filter((i) => {
      // Unicode-aware key: an ASCII-only key is empty for Arabic, Cyrillic or
      // CJK titles, which would make every such item a "duplicate" of the first.
      const k = `t:${i.title.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N} ]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 80)}`;
      if ((k !== 't:' && seen.has(k)) || seen.has(i.id)) return false;
      if (k !== 't:') seen.add(k);
      seen.add(i.id);
      return true;
    });
  // A search shows everything that matches; every other view is balanced.
  return query.q ? unique.slice(0, limit) : balance(unique, limit, query.kind !== 'telegram');
}
