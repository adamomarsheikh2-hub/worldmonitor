// "Breaking" strip under the top bar: the most important news of the last
// hours, one entry per real-world incident, built only from stories already
// in the events table (publisher RSS, the Google News country sweep, GDACS).
// Nothing is written or summarised here: every item is an ingested headline
// with its own publisher, link and publication time.
//
// Selection (deterministic, thresholds below):
//   1. Rows of the last 48 h, re-read with the scorer's current rules
//      (changes.recentEvents: hypotheticals, denials, mis-attributed rows out).
//   2. Opinion, explainers, questions, quotes, plans and threats, court cases,
//      anniversaries, round-ups, sport/entertainment/history and social-media
//      posts are dropped: only reports that something has happened stay.
//   3. Rows group into stories the way the scorer does: a news hazard by
//      country + hazard kind, everything else by event label or title cluster.
//      Stories that are one incident retold are then merged with the scorer's
//      own sameIncident test (a country in common, within 24 h).
//   4. A story is "breaking" only when all three hold:
//      recent        first reported in the last 12 h;
//      corroborated  by 2+ outlets of tier 1-2 (newsSources.ts), or by 3+
//                    independent outlets with one of tier 1-2 among them;
//                    state media and aggregators never count;
//      consequential see consequential(): many deaths, a major attack or
//                    disaster, a coup, a leader killed or removed, war or an
//                    emergency declared, a ceasefire signed.
//   5. Ranked by importance (severity, deaths, outlets) x recency, capped at 10.
//      With fewer than 3 breaking stories the strip is filled to 6 with the most
//      important corroborated stories of the last 24 h (tier 'recent', which the
//      client labels "Top stories", not "Breaking").
import { createHash } from 'node:crypto';
import { BY_ISO3 } from './countryIndex';
import { incidentToll, recentEvents } from './changes';
import { hazardKind } from '../scoring/hazardKinds';
import { isOffTopic } from './newsfilter';
import { classify } from './threat';
import { isStateMedia, sourceInfo, sourceRank, sourceTier } from './newsSources';
import { placeOf, speakerPrefix } from './place';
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
const WINDOW_MS = 48 * HOUR; // rows read: longer than the strip, so yesterday's story isn't "first reported" today
const RECENT_MS = 24 * HOUR; // the fallback shows stories reported within this
const BREAKING_MS = 12 * HOUR; // "breaking" = first reported within this
const MERGE_MS = 24 * HOUR;
const MAX_ITEMS = 10;
const MIN_BREAKING = 3; // fewer than this → fill with recent important stories …
const FILL_TO = 6; // … up to this many in all
const HALF_LIFE_H = 6; // recency weighting of the ranking
const OUTLETS_CAP = 16; // beyond this, more outlets add no importance
const MIN_WORDS = 5; // "Venezuela Prisoners" is a photo caption, not a headline
const PER_COUNTRY = 2; // at most this many stories led by one country

// Not news of an event: opinion, analysis, explainers, questions, reviews.
const OPINION =
  /(?<![\p{L}])(?:opinion|op-ed|oped|editorial|commentary|analysis|analyses|explainer|explained|perspective|letters? to the editor|podcast|newsletter|quiz|what we know|what to know|things to know|in pictures|in photos|photos:|in brief|live updates|at a glance|round-?up|recap|timeline|profile|obituary|remembering|watch:|video:|review:)(?![\p{L}])/iu;
// A question headline, or one opening with a question word (case-sensitive: "WHO declares …" is news).
const QUESTION = /\?\s*(?:[|\-–—].{0,60})?$|^\s*(?:Why|How|What|Who|Should|Could|Can|Is|Are|Will|Would|Does|Do)\s/u;
// Social-media posts and aggregator pages are not publishers.
const NOT_PUBLISHER = /facebook|instagram|tiktok|youtube|twitter|(?:^|\W)x\.com|reddit|linkedin|threads|telegram|substack|medium\.com|howl\.link|blogspot|wordpress/i;
const B = '(?<![\\p{L}])';
const E = '(?![\\p{L}])';
// Said, planned, feared or possible: not something that has happened.
const NOT_YET = new RegExp(
  `${B}(?:could|may|might|would|should|likely|plans? to|planning|set to|poised to|prepar(?:es|ing) (?:to|for)|expected to|on the brink|threatens?|threatened|vows?|vowed|pledges?|warns?|warned|fears?|feared|urges?|calls? (?:for|on)|demands?|considers?|considering|mulls?|weighs?|if|risk of|ahead of|downplays?|rumou?rs?|alleged plot)${E}`,
  'iu',
);
// Courts, inquiries, mourning, anniversaries: follow-ups to an older event.
const AFTERMATH = new RegExp(
  `${B}(?:courts?|trial|judges?|sentenced|jailed|convicted|charged|pleads?|lawsuit|sues?|inquiry|inquest|verdict|ruling|compensation|anniversary|years? (?:ago|after|on|since|later)|months? (?:ago|after|on|since|later)|weeks? (?:ago|after|since|later)|from (?:last |this )?(?:january|february|march|april|may|june|july|august|september|october|november|december)(?:['’]s)? \\p{L}+|memorial|commemorat\\p{L}*|mourn\\p{L}*|funeral|vigil|victims? identified|survivors? (?:struggle|mark|recall|return|remember)|saves? (?:a )?bab(?:y|ies)|delivered from|rebuild\\p{L}*|reconstruct\\p{L}*|aid for|donat\\p{L}*|(?:19|20)\\d{2} (?:disaster|attack|massacre|bombing|earthquake|war))${E}`,
  'iu',
);
// Several stories in one headline: its toll and place can't be told apart.
const ROUND_UP = /;\s|\band other\b.{0,30}\bnews\b|\bnews in\b|\btop (?:stories|headlines)\b/i;
// A seizure of power, or a head of state or government killed or gone.
const COUP = new RegExp(`${B}(?:coup|junta seizes|mutin(?:y|ied)|(?:seize[sd]?|take[sn]?|took) (?:of )?power)${E}`, 'iu');
const LEADER = '(?:president|prime minister|premier|chancellor|king|emir|supreme leader|head of state|dictator|government)';
const LEADER_GONE = new RegExp(
  `${B}${LEADER}${E}.{0,50}${B}(?:dies|dead|killed|assassinated|shot|ousted|overthrown|toppled|deposed|resigns?|resigned|steps down|stepped down|impeached|flees|fled|arrested|detained|captured|collapses?)${E}|` +
    `${B}(?:assassinat\\p{L}*|ousts?|topples?|overthrows?|impeach(?:es|ed)|captures?) .{0,30}${LEADER}${E}`,
  'iu',
);
// "Former prime minister dies aged 88" is an obituary.
const FORMER = /(?<![\p{L}])(?:former|ex-?|late|one-time)[\s-](?:\p{L}+\s+){0,2}(?:president|prime minister|premier|chancellor|king|dictator|leader|head of state)/iu;
const STATE_ACT = new RegExp(
  `${B}(?:declares? (?:war|martial law|independence)|declared (?:war|martial law)|martial law (?:declared|imposed)|(?:declares?|declared|imposes?|imposed) (?:a )?(?:nationwide |national )?state of emergency|nuclear (?:test|strike|weapon used|accident|meltdown)|tests? (?:a )?nuclear|withdraws? from nato|annex(?:es|ed))${E}`,
  'iu',
);
const AGREED = new RegExp(`${B}(?:signed|signs?|agree[sd]?|reach(?:ed|es)?|announce[sd]?|begins?|began|takes? effect|took effect|comes? into force|in effect|accepts?|accepted|seal(?:s|ed))${E}`, 'iu');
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

// Words, weapons and toll of a headline, kept between refreshes (they cost ~0.5 ms each).
const readings = new Map<string, Omit<Sig, 'ts'>>();
function reading(title: string, iso3: string): Omit<Sig, 'ts'> {
  const k = `${iso3}|${title}`;
  let v = readings.get(k);
  if (!v) {
    if (readings.size > 40000) readings.clear();
    v = { sig: sigOf(title), kinds: kindsOf(title), toll: incidentToll(title, iso3) };
    readings.set(k, v);
  }
  return v;
}

const usableCache = new Map<string, boolean>();
function usable(r: EventRow): boolean {
  const k = `${r.rule}|${r.channel}|${r.source}|${r.title}`;
  let v = usableCache.get(k);
  if (v === undefined) {
    if (usableCache.size > 40000) usableCache.clear();
    v = usableNow(r);
    usableCache.set(k, v);
  }
  return v;
}
function usableNow(r: EventRow): boolean {
  if (!r.title || NOT_PUBLISHER.test(r.source)) return false;
  if (r.sourceType !== 'gdacs') {
    if (OPINION.test(r.title) || QUESTION.test(r.title) || isOffTopic(r.title, r.source)) return false;
    if (NOT_YET.test(r.title) || AFTERMATH.test(r.title) || ROUND_UP.test(r.title) || speakerPrefix(r.title)) return false;
  }
  if (r.channel === 'info') return (r.rule === 'info' || r.rule === 'facts-political') && r.sourceType !== 'gdacs';
  // The feed's stricter reading must agree that it is fighting or an attack.
  if (r.channel === 'conflict' && r.sourceType !== 'gdacs' && !classify(r.title).some((c) => c === 'conflict' || c === 'terror')) return false;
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
      g.sigs.push({ ...reading(r.title, r.iso3), ts: r.ts });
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

/** One outlet's names ("BBC", "BBC News") count as one voice. */
const voiceOf = (source: string) => (sourceInfo(source)?.name ?? source).toLowerCase();

/** Second-highest toll over the outlets, so one misread headline can't set it; the lead's own toll if it states one. */
function tollOf(rows: EventRow[], lead: EventRow): number | null {
  const own = reading(lead.title, lead.iso3).toll;
  const best = new Map<string, number>();
  for (const r of rows) {
    const t = reading(r.title, r.iso3).toll;
    if (t != null) best.set(voiceOf(r.source), Math.max(best.get(voiceOf(r.source)) ?? 0, t));
  }
  const tolls = [...best.values()].sort((a, b) => b - a);
  const agreed = tolls[1] ?? (rows.length === 1 || sourceTier(lead.source) <= 2 ? tolls[0] : undefined) ?? 0;
  return Math.max(own ?? 0, agreed) || null;
}

/** Real consequence, by kind of event. `outlets` = independent outlets. */
function consequential(g: Group, titles: string[], deaths: number, outlets: number): boolean {
  const sev = g.severity;
  // Half the headlines must say so: one odd wording is not a coup.
  const most = (re: RegExp) => titles.filter((t) => re.test(t) && !FORMER.test(t)).length * 2 >= titles.length;
  if (outlets >= 4 && (most(COUP) || most(LEADER_GONE) || most(STATE_ACT))) return true;
  switch (g.channel) {
    case 'conflict':
      return sev >= 3 || deaths >= 5 || (sev >= 2 && outlets >= 5);
    case 'hazard':
      return deaths >= 10 || (sev >= 3 && outlets >= 2) || (sev >= 2 && outlets >= 5);
    case 'unrest':
      return deaths >= 5;
    case 'deescalation':
      return outlets >= 5 && most(AGREED);
    default:
      return false;
  }
}

function toItem(g: Group, now: number): (BreakingItem & { rank: number; breaking: boolean }) | null {
  // Lead headline: a full sentence with a link from the most trusted outlet;
  // a publisher named in the headline's own script reads better; the newest breaks ties.
  const fit = (r: EventRow) =>
    (r.url ? 4 : 0) + (r.title.trim().split(/\s+/).length >= MIN_WORDS ? 2 : 0) + (sameScript(r.title, r.source) ? 1 : 0);
  // The lead must say what the story is filed as: same channel where one does.
  const onTopic = (r: EventRow) => (r.channel === g.channel ? 1 : 0);
  const rows = [...g.rows].sort(
    (a, b) => onTopic(b) - onTopic(a) || fit(b) - fit(a) || sourceRank(b.source) - sourceRank(a.source) || b.severity - a.severity || b.ts - a.ts,
  );
  const lead = rows[0];
  if (lead.title.trim().split(/\s+/).length < MIN_WORDS) return null;
  const byPub = new Map<string, EventRow>();
  for (const r of rows) if (!byPub.has(voiceOf(r.source))) byPub.set(voiceOf(r.source), r);
  const outlets = byPub.size;
  const firstMs = Math.min(...g.rows.map((r) => r.ts));
  const latestMs = Math.max(...g.rows.map((r) => r.ts));
  if (now - latestMs > RECENT_MS) return null;
  const official = g.rows.some((r) => r.sourceType === 'gdacs');
  const independent = [...byPub.values()].filter((r) => r.sourceType !== 'gdacs' && sourceTier(r.source) <= 3 && !isStateMedia(r.source));
  const trusted = independent.filter((r) => sourceTier(r.source) <= 2).length;
  const deaths = tollOf(rows, lead);
  const sev = g.severity;
  const ch = g.channel;

  const corroborated = trusted >= 2 || (trusted >= 1 && independent.length >= 3) || (official && trusted >= 1);
  const matters = consequential(g, [...new Set(g.rows.map((r) => r.title))], deaths ?? 0, independent.length);
  const breaking = corroborated && matters && now - firstMs <= BREAKING_MS;
  // Fallback pool: corroborated and of some weight, only not new or not big enough.
  if (!breaking && !(corroborated && (matters || (sev >= 2 && independent.length >= 4) || (deaths ?? 0) >= 3 || (ch === 'deescalation' && independent.length >= 4)))) return null;

  const importance =
    SEV_W[Math.max(0, Math.min(3, sev))] +
    1.2 * Math.log10(1 + (deaths ?? 0)) +
    // Wide pickup matters, but for plain news it is most of the signal, so it counts half.
    (ch === 'info' ? 0.3 : 0.6) * Math.log2(Math.min(OUTLETS_CAP, Math.max(1, independent.length))) +
    0.2 * Math.min(3, trusted);
  const ageH = Math.max(0, (now - latestMs) / HOUR);
  const rank = importance * (0.5 + 0.5 * Math.pow(0.5, ageH / HALF_LIFE_H));

  // Where it happens first, then the other countries it is filed under.
  const home = placeOf(lead.title).countries.find((i) => g.iso3s.has(i)) ?? lead.iso3;
  const iso3s = [home, ...[...g.iso3s].filter((i) => i !== home)].filter((i) => BY_ISO3[i]).slice(0, 4);
  if (!iso3s.length) return null;
  const more: BreakingSource[] = [...byPub.values()]
    .filter((r) => r !== lead && voiceOf(r.source) !== voiceOf(lead.source))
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
