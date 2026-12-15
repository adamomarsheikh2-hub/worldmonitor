// "Breaking" strip under the top bar: the most important news of the last
// hours, one entry per real-world incident, built only from stories already
// in the events table (publisher RSS, the Google News country sweep, GDACS).
// Nothing is written or summarised here: every item is an ingested headline
// with its own publisher, link and publication time.
//
// Selection (deterministic, see BREAKING in the report / thresholds below):
//   1. Rows of the last 24 h, re-read with the scorer's current rules
//      (changes.recentEvents: hypotheticals, denials, mis-attributed rows out).
//   2. Opinion, explainers, questions, court follow-ups and social-media posts
//      are dropped; info-channel stories stay only when they are plain news
//      (rule 'info' / extracted 'political') and widely carried.
//   3. Rows group into stories the way the scorer does: a news hazard by
//      country + hazard kind, everything else by event label or title cluster.
//      Stories that are one incident retold are then merged with the scorer's
//      own sameIncident test (same channel, a country in common, within 24 h).
//   4. A story is "breaking" when it was first reported in the last 12 h,
//      is carried by 2+ outlets (or one publisher at severity 3) and is
//      severe enough: severity 2+, 3+ deaths, severity 1 with 3+ outlets,
//      or a ceasefire / plain news story carried by 4+ outlets.
//   5. Ranked by importance (severity, deaths, outlets) × recency, capped at 15.
//      With fewer than 6 breaking stories the strip is filled with the most
//      important stories of the last 24 h (marked tier 'recent').
import { createHash } from 'node:crypto';
import { BY_ISO3 } from './countryIndex';
import { incidentToll, recentEvents } from './changes';
import { hazardKind } from '../scoring/hazardKinds';
import { kindsOf, sameIncident, sigOf, type Sig } from '../scoring/scorer';
import type { EventRow } from '../scoring/events';
import type { Channel } from '../scoring/rules';

export type BreakingLevel = 'critical' | 'high' | 'medium' | 'info' | 'deesc';

export interface BreakingSource {
  title: string;
  url: string | null;
  source: string;
  publishedMs: number;
}

export interface BreakingItem {
  id: string;
  tier: 'breaking' | 'recent';
  level: BreakingLevel;
  channel: Channel;
  severity: number;
  /** Largest incident toll stated in the story's headlines (reported, not verified). */
  deaths: number | null;
  /** Countries the story is filed under, the lead headline's first. */
  iso3s: string[];
  /** Lead headline (sanitised, one line) and its own publisher, link and time. */
  title: string;
  url: string | null;
  source: string;
  publishedMs: number;
  /** First report of the incident in the window, and the newest. */
  firstMs: number;
  latestMs: number;
  /** Distinct outlets that carried it. */
  outlets: number;
  /** Up to 3 other outlets' headlines, each with its original link. */
  more: BreakingSource[];
}

export interface BreakingResponse {
  items: BreakingItem[];
  generatedAt: number;
  windowHours: number;
}

const HOUR = 3600000;
const WINDOW_MS = 24 * HOUR; // rows read (incidents' first report + fallback)
const BREAKING_MS = 12 * HOUR; // "breaking" = first reported within this
const MERGE_MS = 24 * HOUR;
const MAX_ITEMS = 15;
const MIN_BREAKING = 6; // fewer than this → fill with recent important stories …
const FILL_TO = 10; // … up to this many in all
const HALF_LIFE_H = 6; // recency weighting of the ranking
const OUTLETS_CAP = 16; // beyond this, more outlets add no importance
const UNREST_OUTLETS = 6; // a minor protest or labour strike needs wide pickup
const INFO_OUTLETS = 6; // so does plain political news
const MIN_WORDS = 5; // "Venezuela Prisoners" is a photo caption, not a headline
const PER_COUNTRY = 2; // at most this many stories led by one country

// Not news of an event: opinion, analysis, explainers, questions, reviews.
const OPINION =
  /(?<![\p{L}])(?:opinion|op-ed|oped|editorial|commentary|analysis|analyses|explainer|explained|perspective|letters? to the editor|podcast|newsletter|quiz|what we know|what to know|things to know|in pictures|in photos|photos:|watch:|video:|review:)(?![\p{L}])/iu;
// A question headline, or one opening with a question word (case-sensitive: "WHO declares …" is news).
const QUESTION = /\?\s*(?:[|\-–—].{0,60})?$|^\s*(?:Why|How|What|Who|Should|Could|Can|Is|Are|Will|Would|Does|Do)\s/u;
// Social-media posts and aggregator pages are not publishers.
const NOT_PUBLISHER = /facebook|instagram|tiktok|youtube|twitter|(?:^|\W)x\.com|reddit|linkedin|threads|telegram|substack|medium\.com|howl\.link|blogspot|wordpress/i;
// Plain (info-channel) news is breaking only when it is politics or diplomacy
// of consequence: a head of government, an election, sanctions, nuclear
// weapons, ties cut, a pardon or release, a resignation, an emergency, a summit …
const POLITICAL_NEWS = new RegExp(
  '(?<![\\p{L}])(?:president|prime minister|chancellor|cabinet|parliament|congress|senate|' +
    'election|elections|vote|referendum|impeach\\p{L}*|resign\\p{L}*|ousted|sworn in|inaugurat\\p{L}*|' +
    'sanction\\p{L}*|embargo|blockade|nuclear|ties|diplomat\\p{L}*|ambassador|expel\\p{L}*|' +
    'summit|treaty|talks|accord|pardon\\p{L}*|prisoners?|hostages?|freed|' +
    'state of emergency|martial law|mobili[sz]\\p{L}*|annex\\p{L}*|independence|secession|' +
    'nato|united nations|un security council|security council|g20|g7|eu leaders)(?![\\p{L}])',
  'iu',
);
// Keyword vetoes that mean "not a current event" — never breaking.
const VETO_RULE = /not-current-event|sport|hypothetical|denied|judicial|forecast|policy|elsewhere/;

const LATIN = /\p{Script=Latin}/u;
/** Headline and publisher name in the same script (Latin or not). */
const sameScript = (title: string, source: string) => LATIN.test(title) === LATIN.test(source);

/** One line, no control characters, no "- Publisher" tail, capped. */
export function cleanHeadline(title: string, source: string): string {
  let t = title.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').replace(/\s+/g, ' ').trim();
  const src = source.trim();
  if (src) {
    for (const sep of [' - ', ' | ', ' – ', ' — ']) {
      const tail = `${sep}${src}`;
      if (t.toLowerCase().endsWith(tail.toLowerCase())) t = t.slice(0, -tail.length).trim();
    }
  }
  return t.length > 200 ? `${t.slice(0, 197).trimEnd()}…` : t;
}

const levelOf = (channel: Channel, severity: number): BreakingLevel =>
  channel === 'deescalation' ? 'deesc' : channel === 'info' || severity <= 0 ? 'info' : severity >= 3 ? 'critical' : severity === 2 ? 'high' : 'medium';

interface Group {
  key: string;
  rows: EventRow[];
  channel: Channel;
  severity: number;
  iso3s: Set<string>;
  sigs: Sig[];
}

function usable(r: EventRow): boolean {
  if (!r.title || NOT_PUBLISHER.test(r.source)) return false;
  if (r.sourceType !== 'gdacs' && (OPINION.test(r.title) || QUESTION.test(r.title))) return false;
  if (r.channel === 'info') return (r.rule === 'info' || r.rule === 'facts-political') && r.sourceType !== 'gdacs';
  return !VETO_RULE.test(r.rule);
}

/** Stories → incidents, using the scorer's grouping keys and its sameIncident test. */
function groupRows(rows: EventRow[]): Group[] {
  const by = new Map<string, Group>();
  for (const r of rows) {
    const k =
      r.channel === 'hazard' && r.sourceType !== 'gdacs'
        ? `hz:${r.iso3}:${hazardKind(r.title)}`
        : r.eventKey ?? r.clusterId;
    let g = by.get(k);
    if (!g) {
      g = { key: k, rows: [], channel: r.channel, severity: r.severity, iso3s: new Set(), sigs: [] };
      by.set(k, g);
    }
    g.rows.push(r);
    g.iso3s.add(r.iso3);
    if (r.severity > g.severity) {
      g.severity = r.severity;
      g.channel = r.channel;
    }
  }
  for (const g of by.values()) {
    const seen = new Set<string>();
    for (const r of g.rows) {
      if (seen.has(r.title)) continue;
      seen.add(r.title);
      g.sigs.push({ sig: sigOf(r.title), kinds: kindsOf(r.title), toll: incidentToll(r.title, r.iso3), ts: r.ts });
      if (g.sigs.length >= 8) break;
    }
  }
  // Rewordings of one incident (the scorer's near-duplicate rule), largest stories first.
  const merged: Group[] = [];
  const sorted = [...by.values()].sort((a, b) => b.rows.length - a.rows.length);
  for (const g of sorted) {
    const into = merged.find(
      (m) =>
        // One incident can sit in two channels ("Colombia cuts ties …" as news,
        // "… as clashes escalate" as conflict): the strip shows it once.
        [...g.iso3s].some((i) => m.iso3s.has(i)) &&
        m.sigs.some((a) => g.sigs.some((b) => Math.abs(a.ts - b.ts) <= MERGE_MS && sameIncident(a, b))),
    );
    if (!into) {
      merged.push(g);
      continue;
    }
    into.rows.push(...g.rows);
    for (const i of g.iso3s) into.iso3s.add(i);
    into.sigs.push(...g.sigs.slice(0, 4));
    if (g.severity > into.severity) {
      into.severity = g.severity;
      into.channel = g.channel;
    }
  }
  return merged;
}

const SEV_W = [0.6, 1, 2.2, 3.5];

function toItem(g: Group, now: number): (BreakingItem & { rank: number; breaking: boolean }) | null {
  // Lead headline: a full sentence with a link from the strongest, most reliable
  // report; a publisher named in the headline's own script reads better; the newest breaks ties.
  const fit = (r: EventRow) =>
    (r.url ? 4 : 0) + (r.title.trim().split(/\s+/).length >= MIN_WORDS ? 2 : 0) + (sameScript(r.title, r.source) ? 1 : 0);
  const rows = [...g.rows].sort(
    (a, b) => b.severity - a.severity || fit(b) - fit(a) || b.reliability - a.reliability || b.ts - a.ts,
  );
  const lead = rows[0];
  if (lead.title.trim().split(/\s+/).length < MIN_WORDS) return null;
  const byPub = new Map<string, EventRow>();
  for (const r of rows) if (!byPub.has(r.source.toLowerCase())) byPub.set(r.source.toLowerCase(), r);
  const outlets = byPub.size;
  const firstMs = Math.min(...g.rows.map((r) => r.ts));
  const latestMs = Math.max(...g.rows.map((r) => r.ts));
  const deaths = Math.max(0, ...g.rows.map((r) => r.facts?.deaths ?? incidentToll(r.title, r.iso3) ?? 0)) || null;
  const sev = g.severity;
  const ch = g.channel;
  const hasPublisher = g.rows.some((r) => r.sourceType === 'publisher' || r.sourceType === 'gdacs');

  const corroborated = outlets >= 2 || (sev >= 3 && hasPublisher);
  const strongEnough =
    sev >= 2 ||
    (deaths ?? 0) >= 3 ||
    ((ch === 'conflict' || ch === 'hazard') && sev >= 1 && outlets >= 3) ||
    (ch === 'unrest' && sev >= 1 && outlets >= UNREST_OUTLETS) ||
    (ch === 'deescalation' && outlets >= 4) ||
    (ch === 'info' && outlets >= INFO_OUTLETS && POLITICAL_NEWS.test(lead.title));
  const breaking = corroborated && strongEnough && now - firstMs <= BREAKING_MS;
  // Fallback pool: anything flagged, or political news carried by 3+ outlets.
  if (!breaking && !(sev >= 1 || (outlets >= 3 && POLITICAL_NEWS.test(lead.title)))) return null;

  const importance =
    SEV_W[Math.max(0, Math.min(3, sev))] +
    1.2 * Math.log10(1 + (deaths ?? 0)) +
    // Wide pickup matters, but for plain news it is most of the signal, so it counts half.
    (ch === 'info' ? 0.3 : 0.6) * Math.log2(Math.min(OUTLETS_CAP, Math.max(1, outlets))) +
    (hasPublisher ? 0.3 : 0);
  const ageH = Math.max(0, (now - latestMs) / HOUR);
  const rank = importance * (0.5 + 0.5 * Math.pow(0.5, ageH / HALF_LIFE_H));

  const iso3s = [lead.iso3, ...[...g.iso3s].filter((i) => i !== lead.iso3)].filter((i) => BY_ISO3[i]).slice(0, 4);
  if (!iso3s.length) return null;
  const more: BreakingSource[] = [...byPub.values()]
    .filter((r) => r !== lead && r.source.toLowerCase() !== lead.source.toLowerCase())
    .slice(0, 3)
    .map((r) => ({ title: cleanHeadline(r.title, r.source), url: webUrl(r.url), source: r.source, publishedMs: r.ts }));
  return {
    id: `b-${createHash('sha1').update(g.key).digest('hex').slice(0, 10)}`,
    tier: breaking ? 'breaking' : 'recent',
    level: levelOf(ch, sev),
    channel: ch,
    severity: sev,
    deaths,
    iso3s,
    title: cleanHeadline(lead.title, lead.source),
    url: webUrl(lead.url),
    source: lead.source,
    publishedMs: lead.ts,
    firstMs,
    latestMs,
    outlets,
    more,
    rank,
    breaking,
  };
}

// Only plain web links reach the client: a feed could carry a javascript: or data: URL.
function webUrl(u: string | null | undefined): string {
  if (!u) return '';
  try {
    const x = new URL(u);
    return x.protocol === 'https:' || x.protocol === 'http:' ? x.href : '';
  } catch {
    return '';
  }
}

let cache: { at: number; d: BreakingResponse } | null = null;
let inflight: Promise<BreakingResponse> | null = null;
const TTL = 2 * 60000;

async function build(): Promise<BreakingResponse> {
  const now = Date.now();
  const rows = (await recentEvents(now, WINDOW_MS)).filter((r) => r.ts <= now + 10 * 60000 && usable(r));
  const all = groupRows(rows)
    .map((g) => toItem(g, now))
    .filter((x): x is NonNullable<typeof x> => x != null);
  const byRank = (a: { rank: number }, b: { rank: number }) => b.rank - a.rank;
  // Variety, and a backstop for rewordings the incident test keeps apart ("IDF
  // bombed Hezbollah sites in east Lebanon" / "Israeli military struck Hezbollah
  // infrastructure in eastern Lebanon"): one story per country and channel (over
  // all the countries a story is filed under), and
  // at most PER_COUNTRY per country (a war's next attack waits for the next refresh).
  const perCountry = new Map<string, number>();
  const used = new Set<string>();
  const take = (list: typeof all, max: number) => {
    const out: typeof all = [];
    for (const x of list) {
      if (out.length >= max) break;
      const c = x.iso3s[0];
      const n = perCountry.get(c) ?? 0;
      // Any of its countries: a Russia–Ukraine swap filed under Belarus and under Ukraine/Russia/Belarus is one story.
      const keys = x.iso3s.map((i) => `${i}:${x.channel}`);
      if (n >= PER_COUNTRY || keys.some((k) => used.has(k))) continue;
      perCountry.set(c, n + 1);
      for (const k of keys) used.add(k);
      out.push(x);
    }
    return out;
  };
  const breaking = take(all.filter((x) => x.breaking).sort(byRank), MAX_ITEMS);
  const fill = breaking.length < MIN_BREAKING ? take(all.filter((x) => !x.breaking).sort(byRank), FILL_TO - breaking.length) : [];
  const items = [...breaking, ...fill].map(({ rank: _r, breaking: _b, ...it }) => it);
  return { items, generatedAt: now, windowHours: BREAKING_MS / HOUR };
}

export async function getBreaking(): Promise<BreakingResponse> {
  if (cache && Date.now() - cache.at < TTL) return cache.d;
  inflight ??= build()
    .then((d) => {
      cache = { at: Date.now(), d };
      return d;
    })
    .finally(() => (inflight = null));
  return inflight;
}
