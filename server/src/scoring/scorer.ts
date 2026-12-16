// Country threat score v2 (method threat-v2), every 15 minutes. Additive:
//
//   Score = Structural + Fighting + Last 24 h + Hazards + Unrest + News surge
//           + De-escalation (≤ 0) + UCDP war floor uplift            (0–100)
//
// Verified deaths (up to 40) outweigh headline volume (up to 35 together):
// English-language coverage is uneven (Colombia or Kuwait get far more wire
// copies than Ethiopia or Burkina Faso), so news says *what is happening now*
// and UCDP says *how violent the country is*.
//
// Why additive (v1.1 averaged): an average lets quiet channels pull a war down
// to the middle of the scale, and v1.1 measured fighting as a share of all
// coverage, so diplomacy-heavy coverage diluted wars (Ukraine 48 with 6,195
// verified deaths in a month). Reference: axonia.us scores additively too.
//
//   Structural (3–58) = 3 + 15·wgi + 40·c
//     wgi: World Bank political stability, (0.6 − PV) / 2.8 clamped to 0–1
//     c:   UCDP verified deaths per month over the latest 90 days of candidate
//          events, located in the country + 0.6 × deaths in other countries'
//          events where its government fought; log scale, 1,500/month = 1.
//          Falls back to the annual history when the window isn't available.
//   Fighting (0–25) = 25·(1 − e^(−v/3)) × corroboration, v = conflict stories
//          over 7 days (severity/3 × reliability × duplicate damping × 3-day
//          half-life) — volume, not share. Attacks also count for the attacker
//          at 0.6. Corroboration = 0.5 + 0.5·min(1, c / 0.5): news-only
//          fighting counts half until UCDP verifies violence in the country,
//          or until 3+ distinct direct attacks are carried by 5+ outlets.
//   Last 24 h (0–10) = 10·(1 − e^(−t/1.5)), t = conflict stories < 24 h (12 h half-life).
//   Hazards (0–15) = 0.15 × hazard reading (news incidents, GDACS alerts).
//   Unrest (0–10) = 0.10 × unrest reading.
//   News surge (0–5) = 0.05 × attention vs the country's usual (needs history).
//   De-escalation (−6–0), only with fighting: ceasefire / truce reporting.
//   War floor: UCDP state-based deaths in the country (an attacker is not
//     floored like the country it fights in) annualised from the 90-day window
//     ≥ 1,000 (UCDP's war threshold) and a direct-attack story (conflict,
//     severity ≥ 2) in 7 days → score ≥ 55, rising on a log scale to ≥ 85 at
//     30,000/yr; with no attack story (news blackout) 0.8 × that. Located
//     deaths ≥ 100/yr with an attack story → ≥ 30.
//     The uplift is its own line. Severe (75+) is reserved for UCDP war-level
//     violence: without it the news-derived parts are scaled to stop at 74.
//
// Every part is sourced; the breakdown adds up exactly to the score (a total
// over 100 scales the news-derived parts down to fit).
import { hazardKind } from './hazardKinds';
import pg from 'pg';
import { PG_TIMEOUTS } from '../store';
import { TRACKED, BY_ISO3 } from '../world/countryIndex';
import { kvGet, kvSet } from '../world/persist';
import { baselineFor } from './baseline';
import { historyFor, type RecentViolence } from './ucdp';
import { acledRecent } from './acled';
import { events, type DailyRow, type EventRow } from './events';
import { activeAlert } from './gdacs';
import { onEventsChanged } from './pipeline';
import { classifyFacts, classifyText, deathsIn, type Channel } from './rules';
import { actorsOf, attribute, namesPlace } from './attribution';
import { tokens } from './cluster';
import { isRegion, tagMentions } from '../world/geotag';

export const METHOD_VERSION = 'threat-v2';
const ACLED_MIN = 10; // ACLED deaths per month before it can stand in for UCDP
const EVERY_MS = 15 * 60 * 1000;
export type LiveChannel = 'conflict' | 'recent' | 'hazard' | 'unrest' | 'news' | 'deesc' | 'floor';
const K = 1; // escalation smoothing constant (weighted story units)
const SUSTAINED_SCALE = 0.08; // hazard/unrest reading = 100 × (1 − e^(−share / 0.08))
const MIN_COVERAGE = 6; // stories in 7 days before "no stories" can mean quiet
const VOLUME_SCALE = 10; // unrest volume reading
const SUSTAINED_FLOOR = 15; // about a quiet country's weekly volume: one story can't fill its coverage
const MIN_HISTORY_DAYS = 5;
const HALF_LIFE_SUSTAINED = 72; // hours
const HALF_LIFE_RECENT = 12; // hours
const GDACS_READING = { Green: 15, Orange: 55, Red: 90 } as const;
// threat-v2 parts
const STRUCT_MIN = 3;
const STRUCT_WGI = 15;
const STRUCT_UCDP = 40;
const UCDP_FULL_PER_MONTH = 1500;
const ABROAD_CREDIT = 0.6; // UCDP deaths abroad, and news attacks, credited to the attacker
const FIGHT_MAX = 25;
const FIGHT_SCALE = 3;
const RECENT_MAX = 10;
const RECENT_SCALE = 1.5;
const HAZARD_PTS = 0.15;
const UNREST_PTS = 0.1;
const NEWS_PTS = 0.05;
const DEESC_MAX = 6;
const DEESC_SCALE = 2;
const WAR_DEATHS = 1000; // per year, state-based (UCDP war)
const WAR_FLOOR_MIN = 55;
const WAR_FLOOR_MAX = 85; // at WAR_FLOOR_TOP deaths/yr
const WAR_FLOOR_TOP = 30000;
// News-only fighting counts half until UCDP verifies violence in the country
// (full weight from c = 0.5, about 38 deaths/month). The last 24 h is not
// scaled, so a sudden attack on a peaceful country still shows at once.
const CORROBORATION_MIN = 0.5;
const CORROBORATION_FULL_C = 0.5;
// ...or at once when this many distinct direct attacks are carried by this many outlets.
const CORROBORATION_ATTACKS = 3;
const CORROBORATION_OUTLETS = 5;
const BLACKOUT_FLOOR = 0.8; // war floor kept, reduced, when no direct-attack report reached the feeds this week
const ACTIVE_DEATHS = 100; // per year, located
const ACTIVE_FLOOR = 30;
const SEVERE_GATE = 74; // highest score without UCDP war-level violence
const UCDP_STALE_DAYS = 150; // a window ending longer ago than this is not "recent"

export interface Evidence {
  title: string;
  url: string | null;
  source: string;
  ts: number;
  severity: number;
  rule: string;
}

/** A translatable message: the client renders i18n key `sc.m.<k>` with `v` filled in (numbers raw, dates YYYY-MM-DD). */
export type Msg = { k: string; v?: Record<string, string | number> };

export interface ChannelResult {
  key: LiveChannel;
  value: number | null; // null = unknown
  points: number;
  reading: 'escalation' | 'sustained' | 'official alert' | 'quiet' | 'unknown' | 'ucdp war' | 'ucdp active' | 'capped';
  /** English text (briefs, older clients); `lines` says the same as messages. */
  detail: string;
  lines?: Msg[];
  evidence: Evidence[];
}

export interface Breakdown {
  methodVersion: string;
  asOf: number;
  baseline: {
    value: number;
    points: number;
    source: string;
    estimated: boolean;
    /** Long-term stability, World Bank WGI (0–100, higher = less stable). */
    stability: { value: number; pv: number; year: string } | null;
    /** Past conflict, UCDP organized-violence deaths (0–100). */
    conflict: { value: number; deathsPerYear: number; coverage: string } | null;
    /** UCDP deaths in the latest 90-day window (threat-v2 structural part). */
    recent: (RecentViolence & { perMonth: number }) | null;
    lines?: Msg[];
  };
  channels: ChannelResult[];
  confidence: { value: number; label: 'High' | 'Medium' | 'Low'; notes: string[]; noteMsgs?: Msg[] };
  historyDays: number;
  stories7d: number;
}

export interface CountryScore {
  iso3: string;
  score: number;
  level: 'Severe' | 'High' | 'Elevated' | 'Guarded' | 'Stable';
  breakdown: Breakdown;
  /** Share of the last 7 days' stories per channel, % (for the old split bars and briefs). */
  shares: Record<Channel, number>;
}

/** threat-v2 band floors (fixed, not percentiles); the world tension reading uses them too. */
export const BANDS = { Severe: 75, High: 55, Elevated: 40, Guarded: 25 } as const;
export function bandFor(score: number): CountryScore['level'] {
  if (score >= BANDS.Severe) return 'Severe';
  if (score >= BANDS.High) return 'High';
  if (score >= BANDS.Elevated) return 'Elevated';
  if (score >= BANDS.Guarded) return 'Guarded';
  return 'Stable';
}

const latest = new Map<string, CountryScore>();
let lastRun: number | null = null;
let lastDurationMs = 0;
let running = false;
let applyHook: ((s: CountryScore) => void) | null = null;
let lastSweptFor: (iso3: string) => number | null = () => null;

export function scoreFor(iso3: string): CountryScore | undefined {
  return latest.get(iso3);
}
export function scorerStatus() {
  return { methodVersion: METHOD_VERSION, lastRun, lastDurationMs, countries: latest.size, store: snapshotKind };
}

/** The sweep registers how scores reach the pulses, and when each country was last fetched. */
export function bindScores(apply: (s: CountryScore) => void, lastSwept: (iso3: string) => number | null): void {
  applyHook = apply;
  lastSweptFor = lastSwept;
}

// ---- helpers -----------------------------------------------------------------
const decay = (ageH: number, half: number) => Math.pow(0.5, Math.max(0, ageH) / half);

interface Story {
  key: string;
  /** Duplicate damping: 1 for the strongest copy of a near-duplicate group, then ½, ¼ … */
  mult: number;
  channel: Channel;
  severity: number;
  reliability: number;
  ts: number;
  sourceTypes: Set<string>;
  /** Outlets that carried it. */
  sources: Set<string>;
  top: EventRow;
}

// Hazard incidents: news-covered disasters of one kind in one country, with no
// more than 72 h between reports, are one incident (a blast reported 40 ways is
// one blast; two floods a week apart stay two).
const INCIDENT_GAP_MS = 72 * 3600000;
const INCIDENT_SPAN_MS = 96 * 3600000; // an incident never spans more than 4 days from its first report

function hazardIncidents(rows: EventRow[]): Map<string, string> {
  const byKind = new Map<string, EventRow[]>();
  const others: EventRow[] = [];
  for (const r of rows) {
    // News-reported hazards always group by kind and time: DeepSeek's event
    // labels vary per article ("serbia-factory-blast", "serbia-explosion-toll"),
    // so they can't be trusted to merge one disaster. GDACS alerts keep their ids.
    if (r.channel !== 'hazard' || r.sourceType === 'gdacs') continue;
    const k = hazardKind(r.title);
    if (k === 'other') others.push(r);
    else (byKind.get(k) ?? byKind.set(k, []).get(k)!).push(r);
  }
  const out = new Map<string, string>(); // row id → incident key
  // Unrecognised kinds share no kind word: reports are one incident when they
  // carry the same event label or share distinctive words, within 72 h.
  others.sort((a, b) => a.ts - b.ts);
  const groups: { n: number; first: number; last: number; keys: Set<string>; sigs: Set<string>[] }[] = [];
  for (const r of others) {
    const sig = sigOf(r.title);
    const g = groups.find(
      (g) =>
        r.ts - g.last <= INCIDENT_GAP_MS &&
        r.ts - g.first <= INCIDENT_SPAN_MS &&
        ((r.eventKey != null && g.keys.has(r.eventKey)) || g.sigs.some((x) => sharesWords(x, sig))),
    );
    const grp = g ?? { n: groups.length + 1, first: r.ts, last: r.ts, keys: new Set<string>(), sigs: [] };
    if (!g) groups.push(grp);
    grp.last = r.ts;
    if (r.eventKey) grp.keys.add(r.eventKey);
    grp.sigs.push(sig);
    out.set(r.id, `hazard:other:${grp.n}`);
  }
  for (const [kind, list] of byKind) {
    list.sort((a, b) => a.ts - b.ts);
    let n = 0;
    let last = -Infinity;
    let first = -Infinity;
    for (const r of list) {
      if (r.ts - last > INCIDENT_GAP_MS || r.ts - first > INCIDENT_SPAN_MS) {
        n++;
        first = r.ts;
      }
      last = r.ts;
      out.set(r.id, `hazard:${kind}:${n}`);
    }
  }
  return out;
}

/** One entry per real-world story for a country: highest severity, latest report. */
function storiesOf(rows: EventRow[]): Story[] {
  const by = new Map<string, Story>();
  const incident = hazardIncidents(rows);
  for (const r of rows) {
    const key = incident.get(r.id) ?? r.eventKey ?? r.clusterId;
    const s = by.get(key);
    if (!s) {
      by.set(key, { key, mult: 1, channel: r.channel, severity: r.severity, reliability: r.reliability, ts: r.ts, sourceTypes: new Set([r.sourceType]), sources: new Set([r.source]), top: r });
      continue;
    }
    s.sourceTypes.add(r.sourceType);
    s.sources.add(r.source);
    s.ts = Math.max(s.ts, r.ts); // ages from the newest report: ongoing events stay current
    s.reliability = Math.max(s.reliability, r.reliability);
    if (r.severity > s.severity || (r.severity === s.severity && r.reliability > s.top.reliability)) {
      s.severity = r.severity;
      s.channel = r.channel;
      s.top = r;
    }
  }
  return [...by.values()];
}

// Near-duplicate damping: one incident reported many ways counts about once.
// Title clustering and DeepSeek event labels both miss rewordings ("Gunmen kill
// at least 13 people in guerrilla-controlled region of Colombia", "Massacre at
// a private party: 13 dead in Colombia"). Flagged stories in one channel within
// 48 h are one incident when they state the same death toll (3 or more) and
// share a distinctive word (or the toll is 10+ and they are within 24 h, or the
// same weapon and victims within 24 h: "Six soldiers killed in drone attacks",
// "Drone ambush kills 6 soldiers"), or share at least two distinctive words
// making up half of the shorter headline.
// Compared with each member, not a growing union, so a war's distinct attacks
// stay distinct. Copies count ½, ¼ … of the strongest, so 34 copies weigh < 2.
const DUP_WINDOW_MS = 48 * 3600000;
const DUP_OVERLAP = 0.5;
const DUP_MIN_SHARED = 2;
const DUP_MIN_TOLL = 3;
const DUP_TOLL_ALONE = 10; // a toll this large, within 24 h, needs no shared word
const DUP_TOLL_ALONE_MS = 24 * 3600000;
const GENERIC = new Set(
  ('attack strike kill death dead toll injur wound drone missile rocket bomb blast explosion fire forc troop army ' +
    'military soldier civilian claim official govern minist president leader police protest clash war conflict ' +
    'report say says new latest update least people after amid over near more than' ).split(' ').filter(Boolean),
);
const stem = (w: string) => w.replace(/(?:ies)$/, 'y').replace(/(?<=[a-z]{3})(?:es|s)$/, '');
export function sigOf(title: string): Set<string> {
  let t = title;
  for (const m of tagMentions(title).reverse()) {
    if (isRegion(title.slice(m.index, m.index + m.length))) continue; // "Darfur", "Balochistan": a distinctive place
    t = t.slice(0, m.index) + ' ' + t.slice(m.index + m.length);
  }
  const out = new Set<string>();
  for (const w of tokens(t)) if (![...GENERIC].some((g) => w.startsWith(g))) out.add(stem(w));
  return out;
}
/** Two headlines share distinctive words: two or more, or one that is half of the shorter. */
function sharesWords(a: Set<string>, b: Set<string>): boolean {
  let shared = 0;
  for (const w of a) if (b.has(w)) shared++;
  return shared >= DUP_MIN_SHARED || (shared >= 1 && shared / Math.min(a.size, b.size) >= DUP_OVERLAP);
}
// Weapon and victim words: too common to match headlines alone, but with the
// same toll on the same day two of them in common name one incident.
const KIND = /^(?:dron|missil|rocket|bomb|blast|explos|airstrik|shell|gunm|soldier|troop|civilian|police|officer|child|student|worker|miner|farmer|villager)/;
const DUP_MIN_KINDS = 2;
export const kindsOf = (title: string) => new Set([...tokens(title)].map((w) => KIND.exec(w)?.[0]).filter((k): k is string => k != null));
export type Sig = { sig: Set<string>; kinds: Set<string>; toll: number | null; ts: number };
export function sameIncident(a: Sig, b: Sig): boolean {
  let shared = 0;
  for (const w of a.sig) if (b.sig.has(w)) shared++;
  if (a.toll != null && a.toll === b.toll && a.toll >= DUP_MIN_TOLL) {
    // Same toll (3+) plus a distinctive word in common (a place, group or
    // name; generic war words and country names are excluded from sig) within
    // the 48 h group window (DUP_WINDOW_MS): one incident retold. A toll of 10+ within 24 h
    // is rare enough to be one incident without a shared word. Since f17a5d6.
    if (shared >= 1) return true;
    const sameDay = Math.abs(a.ts - b.ts) <= DUP_TOLL_ALONE_MS;
    if (a.toll >= DUP_TOLL_ALONE && sameDay) return true;
    let kinds = 0;
    for (const k of a.kinds) if (b.kinds.has(k)) kinds++;
    // Wire copy of one attack is reworded by every outlet ("Six soldiers
    // killed in drone attack near the border" / "Drone ambush kills 6
    // soldiers"), so same country + same toll (3+) + same day + two shared
    // weapon/victim kinds is one incident. Two distinct attacks matching all
    // of that are rare, and a merge only damps weight, it never drops one.
    if (sameDay && a.toll >= 3 && kinds >= DUP_MIN_KINDS) return true;
  }
  return shared >= DUP_MIN_SHARED && shared / Math.min(a.sig.size, b.sig.size) >= DUP_OVERLAP;
}
function dampDuplicates(stories: Story[]): void {
  type M = Sig & { s: Story };
  const groups: { ch: Channel; ts: number; members: M[] }[] = [];
  const flagged = stories.filter((s) => s.severity > 0 && !s.key.startsWith('hazard:')).sort((a, b) => a.ts - b.ts);
  for (const s of flagged) {
    const m: M = { s, sig: sigOf(s.top.title), kinds: kindsOf(s.top.title), toll: deathsIn(s.top.title), ts: s.ts };
    const g = groups.find((g) => g.ch === s.channel && s.ts - g.ts <= DUP_WINDOW_MS && g.members.some((x) => sameIncident(x, m)));
    if (g) g.members.push(m);
    else groups.push({ ch: s.channel, ts: s.ts, members: [m] });
  }
  for (const g of groups) {
    g.members.sort((a, b) => b.s.severity * b.s.reliability - a.s.severity * a.s.reliability);
    g.members.forEach((m, i) => (m.s.mult = Math.pow(0.5, i)));
  }
}

function median(xs: number[]): number {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function escalationReading(today: number, med: number): number {
  const r = (today + K) / (med + K);
  if (r <= 1.25) return 0;
  return Math.min(100, (100 * Math.log(r / 1.25)) / Math.log(6));
}

/** Integer points that add up exactly to the rounded total (largest remainder). */
function apportion(parts: number[]): number[] {
  const total = Math.round(parts.reduce((a, b) => a + b, 0));
  const floors = parts.map(Math.floor);
  let left = total - floors.reduce((a, b) => a + b, 0);
  const order = parts.map((p, i) => [p - Math.floor(p), i] as const).sort((a, b) => b[0] - a[0]);
  for (const [, i] of order) {
    if (left <= 0) break;
    floors[i] += 1;
    left -= 1;
  }
  return floors;
}

// ---- one country ---------------------------------------------------------------
function scoreCountry(
  iso3: string,
  rows: EventRow[],
  history: Map<string, Map<string, { weight: number; stories: number }>>, // day → channel → totals
  now: number,
  collectStart: number | null, // when the collector first stored anything
): CountryScore {
  const stories = storiesOf(rows);
  dampDuplicates(stories);
  const ageH = (s: Story) => (now - s.ts) / 3600000;
  const w = (s: Story) => (s.severity / 3) * s.reliability * s.mult;

  // Denominator for shares: every story, any channel, by reliability and recency.
  const denom = Math.max(
    SUSTAINED_FLOOR,
    stories.reduce((a, s) => a + s.reliability * s.mult * decay(ageH(s), HALF_LIFE_SUSTAINED), 0),
  );
  // History counts only whole days the collector was running. Days before
  // that hold back-dated articles found later, which would make the "usual"
  // volume look near zero and any busy day look like a surge.
  const todayStart = Date.parse(new Date(now).toISOString().slice(0, 10));
  const firstFull = collectStart == null ? todayStart : Date.parse(new Date(collectStart).toISOString().slice(0, 10)) + 86400000;
  const historyDays = Math.max(0, Math.min(28, Math.round((todayStart - firstFull) / 86400000)));
  const dailyOf = (pick: (d: Map<string, { weight: number; stories: number }>) => number) => {
    if (historyDays < MIN_HISTORY_DAYS) return null;
    const vals: number[] = [];
    for (let t = todayStart - historyDays * 86400000; t < todayStart; t += 86400000) {
      const d = history.get(new Date(t).toISOString().slice(0, 10));
      vals.push(d ? pick(d) : 0);
    }
    return median(vals.slice(-28));
  };

  const evidenceFor = (ch: Channel) =>
    stories
      .filter((s) => s.channel === ch && s.severity > 0)
      .sort((a, b) => w(b) * decay(ageH(b), HALF_LIFE_SUSTAINED) - w(a) * decay(ageH(a), HALF_LIFE_SUSTAINED))
      .slice(0, 4)
      .map((s) => ({ title: s.top.title, url: s.top.url, source: s.top.source, ts: s.ts, severity: s.severity, rule: s.top.rule }));

  const channels: ChannelResult[] = [];
  // Too little coverage to tell quiet from unseen: news-derived parts are unknown (0 points).
  const thinCoverage = stories.length < MIN_COVERAGE;
  const storyWord = (n: number) => `${n} ${n === 1 ? 'story' : 'stories'}`;

  // ---- Fighting (sustained) and the last 24 h: conflict stories by volume.
  const conflict = stories.filter((s) => s.channel === 'conflict');
  const vol = conflict.reduce((a, s) => a + w(s) * decay(ageH(s), HALF_LIFE_SUSTAINED), 0);
  const today = conflict.filter((s) => ageH(s) < 24).reduce((a, s) => a + w(s) * decay(ageH(s), HALF_LIFE_RECENT), 0);
  const attacks = conflict.filter((s) => s.severity >= 2);
  const credited = conflict.filter((s) => s.top.id.includes(':by:')).length;
  const fightRaw = FIGHT_MAX * (1 - Math.exp(-vol / FIGHT_SCALE));
  // Structural inputs first: verified violence corroborates news-only fighting.
  const base = baselineFor(iso3);
  const wgi = base.stability ? Math.max(0, Math.min(1, (0.6 - base.stability.pv) / 2.8)) : 0.5;
  const rv = recentViolence(iso3, now);
  const ucdpPerMonth = rv ? (rv.located + ABROAD_CREDIT * rv.abroad) / 3 : (base.conflict?.deathsPerYear ?? 0) / 12;
  // ACLED counts gang and cartel violence UCDP largely misses (Haiti, Mexico,
  // Ecuador). The larger monthly figure is used, never the sum: both record many
  // of the same events. The war floor below stays UCDP-only (its war threshold).
  const acled = acledRecent(iso3, now);
  // Below ACLED_MIN a month, isolated deaths (one riot, one shooting) would move a
  // quiet country by several points on the log scale; UCDP's own threshold filters them.
  const useAcled = !!acled && acled.perMonth >= ACLED_MIN && acled.perMonth > ucdpPerMonth;
  const perMonth = useAcled ? acled!.perMonth : ucdpPerMonth;
  const c = Math.max(0, Math.min(1, Math.log10(1 + perMonth) / Math.log10(1 + UCDP_FULL_PER_MONTH)));
  // A new front UCDP can't have recorded yet: several distinct direct attacks,
  // carried by several outlets, are corroboration enough.
  const leadAttacks = attacks.filter((s) => s.mult === 1);
  const outlets = new Set(leadAttacks.flatMap((s) => [...s.sources])).size;
  const newsCorroborated = leadAttacks.length >= CORROBORATION_ATTACKS && outlets >= CORROBORATION_OUTLETS;
  const corroboration = newsCorroborated
    ? 1
    : CORROBORATION_MIN + (1 - CORROBORATION_MIN) * Math.min(1, c / CORROBORATION_FULL_C);
  const fight = fightRaw * corroboration;
  const recentPts = RECENT_MAX * (1 - Math.exp(-today / RECENT_SCALE));
  const unknownConflict = thinCoverage && conflict.length === 0;
  const unknownMsg: Msg = { k: 'unknown', v: { n: stories.length } };
  const unknownText = `Too little coverage to tell (${storyWord(stories.length)} in 7 days)`;
  // Corroboration only matters when there is fighting to scale.
  const corrobNote = corroboration < 1 && conflict.length > 0;
  channels.push({
    key: 'conflict',
    value: unknownConflict ? null : Math.round((100 * fight) / FIGHT_MAX),
    points: 0,
    reading: unknownConflict ? 'unknown' : fight > 0 ? 'sustained' : 'quiet',
    detail: unknownConflict
      ? unknownText
      : conflict.length === 0
        ? 'No fighting reported in 7 days'
        : `${storyWord(conflict.length)} of fighting in 7 days (${attacks.length} direct attacks${credited ? `, ${credited} as the attacker` : ''}), weighted volume ${vol.toFixed(1)}` +
          (corrobNote ? `; ×${corroboration.toFixed(2)} until UCDP verifies violence here` : ''),
    lines: unknownConflict
      ? [unknownMsg]
      : conflict.length === 0
        ? [{ k: 'quiet' }]
        : [
            { k: 'fight', v: { n: conflict.length, attacks: attacks.length } },
            ...(credited ? [{ k: 'fightAttacker', v: { n: credited } }] : []),
            ...(corrobNote ? [{ k: 'fightCorrob', v: { x: Math.round(corroboration * 100) / 100 } }] : []),
          ],
    evidence: unknownConflict ? [] : evidenceFor('conflict'),
  });
  const todayR = Math.round(today * 10) / 10;
  channels.push({
    key: 'recent',
    value: unknownConflict ? null : Math.round((100 * recentPts) / RECENT_MAX),
    points: 0,
    reading: unknownConflict ? 'unknown' : recentPts > 0 ? 'escalation' : 'quiet',
    detail: unknownConflict
      ? unknownText
      : todayR > 0
        ? `Weighted fighting reports in the last 24 h: ${today.toFixed(1)}`
        : 'No fighting reported in the last 24 h',
    lines: unknownConflict ? [unknownMsg] : todayR > 0 ? [{ k: 'recent', v: { v: todayR } }] : [{ k: 'quiet' }],
    evidence: [],
  });

  // ---- Hazards and unrest: readings 0–100 as in v1.1, scaled to points.
  for (const ch of ['hazard', 'unrest'] as const) {
    const inCh = stories.filter((s) => s.channel === ch);
    const sustainedShare = inCh.reduce((a, s) => a + w(s) * decay(ageH(s), HALF_LIFE_SUSTAINED), 0) / denom;
    const sustained = 100 * (1 - Math.exp(-sustainedShare / SUSTAINED_SCALE));
    const todayCh = inCh.filter((s) => ageH(s) < 24).reduce((a, s) => a + w(s) * decay(ageH(s), HALF_LIFE_RECENT), 0);
    const med = dailyOf((d) => d.get(ch)?.weight ?? 0);
    const escalation = med == null ? null : escalationReading(todayCh, med);
    const volCh = inCh.reduce((a, s) => a + w(s) * decay(ageH(s), HALF_LIFE_SUSTAINED), 0);
    const volume = ch === 'hazard' ? 0 : 100 * (1 - Math.exp(-volCh / VOLUME_SCALE));
    const steady = Math.max(sustained, volume);
    let value = Math.max(steady, escalation ?? 0);
    let reading: ChannelResult['reading'] =
      value === 0 ? 'quiet' : escalation != null && escalation >= steady ? 'escalation' : 'sustained';
    const pct = Math.round(sustainedShare * 100);
    const quiet = inCh.length === 0;
    let detail = quiet
      ? `No ${ch === 'hazard' ? 'hazards' : 'unrest'} reported in 7 days`
      : `${inCh.length} ${ch === 'hazard' ? (inCh.length === 1 ? 'incident' : 'incidents') : inCh.length === 1 ? 'story' : 'stories'} in 7 days, ${pct}% of weighted coverage` +
        (med == null ? '' : `; last 24 h ${todayCh.toFixed(1)} vs usual ${med.toFixed(1)}`);
    const lines: Msg[] = quiet
      ? [{ k: ch === 'hazard' ? 'quietHazard' : 'quietUnrest' }]
      : [
          { k: ch, v: { n: inCh.length, pct } },
          ...(med == null ? [] : [{ k: 'vsUsual', v: { today: Math.round(todayCh * 10) / 10, usual: Math.round(med * 10) / 10 } }]),
        ];
    if (ch === 'hazard') {
      const alert = activeAlert(iso3);
      if (alert) {
        const official = GDACS_READING[alert.level];
        detail += `; GDACS ${alert.level} alert: ${alert.type} ${alert.name}`.trimEnd();
        lines.push({ k: 'gdacs', v: { level: alert.level, type: alert.type, name: alert.name ?? '' } });
        if (official > value) {
          value = official;
          reading = 'official alert';
        }
      }
    }
    const unknown = thinCoverage && inCh.length === 0 && !(ch === 'hazard' && activeAlert(iso3));
    channels.push({
      key: ch,
      value: unknown ? null : Math.round(value * 10) / 10,
      points: 0,
      reading: unknown ? 'unknown' : reading,
      detail: unknown ? unknownText : detail,
      lines: unknown ? [unknownMsg] : lines,
      evidence: unknown ? [] : evidenceFor(ch),
    });
  }

  // ---- News surge: attention against the country's usual volume.
  {
    const todayAll = stories.filter((s) => ageH(s) < 24).reduce((a, s) => a + s.reliability, 0);
    const med = dailyOf((d) => [...d.values()].reduce((a, v) => a + v.stories, 0));
    const value = med == null || thinCoverage ? null : escalationReading(todayAll, med);
    channels.push({
      key: 'news',
      value: value == null ? null : Math.round(value * 10) / 10,
      points: 0,
      reading: value == null ? 'unknown' : value > 0 ? 'escalation' : 'quiet',
      detail:
        med == null
          ? `Needs ${MIN_HISTORY_DAYS} days of history (has ${historyDays})`
          : value == null
            ? unknownText
            : `${todayAll.toFixed(1)} weighted stories in 24 h vs usual ${med.toFixed(1)}`,
      lines:
        med == null
          ? [{ k: 'newsNeeds', v: { need: MIN_HISTORY_DAYS, have: historyDays } }]
          : value == null
            ? [unknownMsg]
            : [{ k: 'news', v: { today: Math.round(todayAll * 10) / 10, usual: Math.round(med * 10) / 10 } }],
      evidence: [],
    });
  }

  // ---- De-escalation: ceasefire / truce / withdrawal reporting, only with fighting.
  const deescStories = stories.filter((s) => s.channel === 'deescalation');
  const de = deescStories.reduce((a, s) => a + s.reliability * s.mult * decay(ageH(s), HALF_LIFE_SUSTAINED), 0);
  const deesc = fight > 0 ? -DEESC_MAX * (1 - Math.exp(-de / DEESC_SCALE)) : 0;
  channels.push({
    key: 'deesc',
    value: Math.round((100 * -deesc) / DEESC_MAX),
    points: 0,
    reading: deesc < 0 ? 'sustained' : 'quiet',
    detail: deescStories.length
      ? `${storyWord(deescStories.length)} of ceasefires or talks in 7 days${fight > 0 ? '' : ' (no fighting to offset)'}`
      : 'No ceasefire or truce reporting in 7 days',
    lines: deescStories.length
      ? [{ k: fight > 0 ? 'deesc' : 'deescNoFight', v: { n: deescStories.length } }]
      : [{ k: 'deescNone' }],
    evidence: stories
      .filter((s) => s.channel === 'deescalation')
      .sort((a, b) => b.ts - a.ts)
      .slice(0, 3)
      .map((s) => ({ title: s.top.title, url: s.top.url, source: s.top.source, ts: s.ts, severity: s.severity, rule: s.top.rule })),
  });

  // ---- Structural: World Bank stability + UCDP verified deaths (latest 90 days).
  const structural = STRUCT_MIN + STRUCT_WGI * wgi + STRUCT_UCDP * c;

  // ---- Sum the parts; cap at 100 by scaling the news-derived positive parts.
  const pts: Record<LiveChannel, number> = {
    conflict: unknownConflict ? 0 : fight,
    recent: unknownConflict ? 0 : recentPts,
    hazard: HAZARD_PTS * (channels.find((x) => x.key === 'hazard')!.value ?? 0),
    unrest: UNREST_PTS * (channels.find((x) => x.key === 'unrest')!.value ?? 0),
    news: NEWS_PTS * (channels.find((x) => x.key === 'news')!.value ?? 0),
    deesc,
    floor: 0,
  };
  const positive = ['conflict', 'recent', 'hazard', 'unrest', 'news'] as const;
  let subtotal = structural + Object.values(pts).reduce((a, b) => a + b, 0);
  let capped = false;
  let gated = false;
  if (subtotal > 100) {
    const room = 100 - structural - deesc; // what the positive parts may add up to
    const pos = positive.reduce((a, k) => a + pts[k], 0);
    for (const k of positive) pts[k] = (pts[k] * room) / pos;
    subtotal = 100;
    capped = true;
  }

  // ---- UCDP war floor: verified state-based violence plus a direct attack this week.
  const days = rv ? (Date.parse(`${rv.to}T00:00:00Z`) - Date.parse(`${rv.from}T00:00:00Z`)) / 86400000 + 1 : 90;
  // Deaths where its government fought abroad count at ABROAD_CREDIT, as in
  // the structural part: an attacker is not floored like the country it fights in.
  const stateAbroad = rv?.stateAbroad ?? 0;
  const statePerYear = rv ? ((rv.stateBased - stateAbroad + ABROAD_CREDIT * stateAbroad) * 365) / days : 0;
  // The floor itself counts state-based deaths in the country only (older
  // tables without stateAbroad: at most the located deaths). Abroad deaths
  // still count in the structural part and for the Severe gate.
  const stateHere = rv ? (rv.stateAbroad != null ? rv.stateBased - rv.stateAbroad : Math.min(rv.stateBased, rv.located)) : 0;
  const hereWarPerYear = (stateHere * 365) / days;
  const locatedPerYear = rv ? (rv.located * 365) / days : 0;
  let floor = 0;
  let floorWhy = '';
  let floorMsg: Msg | null = null;
  if (hereWarPerYear >= WAR_DEATHS) {
    floor = WAR_FLOOR_MIN + (WAR_FLOOR_MAX - WAR_FLOOR_MIN) * Math.min(1, Math.log10(hereWarPerYear / WAR_DEATHS) / Math.log10(WAR_FLOOR_TOP / WAR_DEATHS));
    // News blackout (Sahel): UCDP's window is recent (stale windows are
    // dropped), so the war is still on record; keep a reduced floor.
    if (attacks.length === 0) {
      floor *= BLACKOUT_FLOOR;
      floorWhy = `UCDP war: ≈ ${Math.round(hereWarPerYear).toLocaleString('en')} state-based deaths/yr in the country (${rv!.from} – ${rv!.to}), no direct-attack report this week → at least ${Math.round(floor)}`;
      floorMsg = { k: 'floorWarQuiet', v: { deaths: Math.round(hereWarPerYear), from: rv!.from, to: rv!.to, floor: Math.round(floor) } };
    } else {
      floorWhy = `UCDP war: ≈ ${Math.round(hereWarPerYear).toLocaleString('en')} state-based deaths/yr (${rv!.from} – ${rv!.to}) and ${attacks.length} direct-attack ${attacks.length === 1 ? 'report' : 'reports'} this week → at least ${Math.round(floor)}`;
      floorMsg = { k: 'floorWar', v: { deaths: Math.round(hereWarPerYear), from: rv!.from, to: rv!.to, attacks: attacks.length, floor: Math.round(floor) } };
    }
  } else if (attacks.length > 0 && locatedPerYear >= ACTIVE_DEATHS) {
    floor = ACTIVE_FLOOR;
    floorWhy = `UCDP active conflict: ≈ ${Math.round(locatedPerYear).toLocaleString('en')} deaths/yr in the country and a direct attack this week → at least ${floor}`;
    floorMsg = { k: 'floorActive', v: { deaths: Math.round(locatedPerYear), floor } };
  }
  // Severe needs verified war: otherwise trim the news-derived parts to 74.
  if (statePerYear < WAR_DEATHS && subtotal > SEVERE_GATE) {
    const room = SEVERE_GATE - structural - pts.deesc;
    const pos = positive.reduce((a, k) => a + pts[k], 0);
    if (pos > 0 && room >= 0) for (const k of positive) pts[k] = (pts[k] * room) / pos;
    subtotal = structural + Object.values(pts).reduce((a, b) => a + b, 0);
    gated = true;
  }
  if (floor > subtotal) pts.floor = floor - subtotal;
  channels.push({
    key: 'floor',
    value: floor ? Math.round(floor) : 0,
    points: 0,
    reading: floor ? (hereWarPerYear >= WAR_DEATHS ? 'ucdp war' : 'ucdp active') : 'quiet',
    detail: floor
      ? pts.floor > 0
        ? `${floorWhy}; lifts the score by the difference`
        : `${floorWhy}; already reached without it`
      : 'No UCDP war floor',
    lines: floorMsg
      ? [floorMsg] // floorLift / floorReached added once the points are known
      : [{ k: 'floorNone' }],
    evidence: [],
  });
  const conflictCh = channels.find((x) => x.key === 'conflict')!;
  if (capped) {
    conflictCh.detail += ' (scaled to keep the total at 100)';
    conflictCh.lines?.push({ k: 'fightCapped' });
  }
  if (gated) {
    conflictCh.detail += ` (scaled to stop at ${SEVERE_GATE}: Severe needs UCDP war-level violence)`;
    conflictCh.lines?.push({ k: 'fightGated', v: { cap: SEVERE_GATE } });
  }

  const order: LiveChannel[] = ['conflict', 'recent', 'hazard', 'unrest', 'news', 'deesc', 'floor'];
  const [bPoints, ...chPoints] = apportion([structural, ...order.map((k) => pts[k])]);
  order.forEach((k, i) => (channels.find((x) => x.key === k)!.points = chPoints[i]));
  const floorCh = channels.find((x) => x.key === 'floor')!;
  if (floorMsg) {
    floorCh.lines!.push(pts.floor > 0 ? { k: 'floorLift', v: { pts: floorCh.points } } : { k: 'floorReached' });
    if (pts.floor > 0) floorCh.detail = `${floorWhy}; lifts the score by ${floorCh.points}`;
  }
  channels.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
  const score = Math.max(0, Math.min(100, bPoints + chPoints.reduce((a, b) => a + b, 0)));
  const known = channels.filter((x) => x.value != null);

  // Confidence: history, independent source types, freshness, known channels, UCDP window.
  const types = new Set(stories.flatMap((s) => [...s.sourceTypes]));
  const swept = lastSweptFor(iso3);
  const fresh = swept == null ? 0 : now - swept < 3 * 3600000 ? 1 : now - swept < 12 * 3600000 ? 0.5 : 0;
  const notes: string[] = [];
  const noteMsgs: Msg[] = [];
  const note = (text: string, msg: Msg) => (notes.push(text), noteMsgs.push(msg));
  if (historyDays < 14) note(`${historyDays} of 14 days of news history`, { k: 'history', v: { have: historyDays } });
  if (types.size < 2)
    note(types.size ? `one source type (${[...types][0]})` : 'no sources yet', types.size ? { k: 'oneType', v: { type: [...types][0] } } : { k: 'noSources' });
  if (fresh < 1) note(swept == null ? 'news not fetched yet' : 'news more than 3 h old', { k: swept == null ? 'notFetched' : 'stale' });
  if (known.length < channels.length)
    note(`${channels.length - known.length} part(s) unknown`, { k: 'partsUnknown', v: { n: channels.length - known.length } });
  if (base.estimated) note('no World Bank stability figure (median used)', { k: 'noWgi' });
  if (!rv) note('no recent UCDP window (annual history used)', { k: 'noUcdpWindow' });
  const conf = Math.round(
    100 *
      (0.3 * Math.min(1, historyDays / 14) +
        0.2 * Math.min(1, types.size / 2) +
        0.2 * fresh +
        0.15 * (known.length / channels.length) +
        0.15 * (rv ? 1 : base.conflict ? 0.5 : 0)),
  );

  const shares = Object.fromEntries(
    (['conflict', 'unrest', 'hazard', 'deescalation', 'info'] as Channel[]).map((ch) => [
      ch,
      stories.length ? Math.round((100 * stories.filter((s) => s.channel === ch).length) / stories.length) : 0,
    ]),
  ) as Record<Channel, number>;

  return {
    iso3,
    score,
    level: bandFor(score),
    shares,
    breakdown: {
      methodVersion: METHOD_VERSION,
      asOf: now,
      baseline: {
        value: Math.round((100 * (structural - STRUCT_MIN)) / (STRUCT_WGI + STRUCT_UCDP)),
        points: bPoints,
        source: [
          base.stability
            ? `Stability ${Math.round(100 * wgi)} (World Bank ${base.stability.year}, ${base.stability.pv.toFixed(2)})`
            : 'Stability unknown (no World Bank figure; median used)',
          useAcled
            ? `armed violence ≈ ${Math.round(perMonth).toLocaleString('en')} deaths/month (ACLED ${acled!.from} – ${acled!.to}: ${acled!.total.toLocaleString('en')}; UCDP ≈ ${Math.round(ucdpPerMonth).toLocaleString('en')}/month)`
            : rv
            ? `armed violence ≈ ${Math.round(perMonth).toLocaleString('en')} deaths/month (UCDP ${rv.from} – ${rv.to}: ${rv.located.toLocaleString('en')} in the country${rv.abroad ? `, ${rv.abroad.toLocaleString('en')} where its government fought abroad` : ''})`
            : base.conflict
              ? `armed violence ≈ ${Math.round(perMonth).toLocaleString('en')} deaths/month (UCDP yearly ≈ ${base.conflict.deathsPerYear.toLocaleString('en')})`
              : 'armed violence unknown (UCDP unavailable)',
        ].join(' · '),
        lines: [
          base.stability
            ? { k: 'stability', v: { score: Math.round(100 * wgi), year: base.stability.year, pv: Math.round(base.stability.pv * 100) / 100 } }
            : { k: 'stabilityUnknown' },
          useAcled
            ? { k: 'acledRecent', v: { perMonth: Math.round(perMonth), from: acled!.from, to: acled!.to, total: acled!.total, ucdp: Math.round(ucdpPerMonth) } }
            : rv
            ? { k: 'ucdpRecent', v: { perMonth: Math.round(perMonth), from: rv.from, to: rv.to, located: rv.located, abroad: rv.abroad } }
            : base.conflict
              ? { k: 'ucdpYearly', v: { perMonth: Math.round(perMonth), perYear: base.conflict.deathsPerYear } }
              : { k: 'ucdpUnknown' },
        ],
        estimated: base.estimated,
        stability: base.stability,
        conflict: base.conflict,
        recent: rv ? { ...rv, perMonth: Math.round(perMonth) } : null,
      },
      channels,
      confidence: { value: conf, label: conf >= 70 ? 'High' : conf >= 45 ? 'Medium' : 'Low', notes, noteMsgs },
      historyDays,
      stories7d: stories.length,
    },
  };
}

/** The latest UCDP 90-day window for a country, or null when missing or stale. */
function recentViolence(iso3: string, now: number): RecentViolence | null {
  const h = historyFor(iso3);
  const r = h?.recent;
  if (!r) return null;
  if (now - Date.parse(`${r.to}T00:00:00Z`) > UCDP_STALE_DAYS * 86400000) return null;
  return r;
}

// ---- all countries ---------------------------------------------------------------
export async function runScoring(reason: string): Promise<void> {
  if (running) return;
  running = true;
  const started = Date.now();
  try {
    const now = Date.now();
    const collectStart = await events().firstSeen();
    // Stored labels date from when each story arrived. Stories are re-read
    // with the current rules (on copies: the store is not changed), and dropped
    // from a country the current attribution rules no longer give them to.
    // Stories with extracted facts keep DeepSeek's channel and severity unless
    // a keyword safeguard (history, sport, denial, forecast, hazard funding)
    // vetoes them, and keep its country unless the headline names a place and
    // the rules say it is another one. GDACS alerts keep theirs. The daily
    // history keeps the stored labels; it renews as days pass.
    const recent: EventRow[] = [];
    for (const r of await events().since(now - 7 * 86400000)) {
      if (r.sourceType === 'gdacs' || r.rule === 'facts-elsewhere' || (!r.facts && r.rule.startsWith('facts-'))) {
        recent.push(r);
        continue;
      }
      if (r.facts) {
        if (namesPlace(r.title) && !attribute(r.title, r.iso3).includes(r.iso3)) continue;
        const c = classifyFacts(r.facts, r.title);
        recent.push({ ...r, channel: c.channel, severity: c.severity, rule: c.rule });
        continue;
      }
      if (!attribute(r.title, r.iso3).includes(r.iso3)) continue;
      const c = classifyText(r.title);
      recent.push({ ...r, channel: c.channel, severity: c.severity, rule: c.rule });
    }
    // Belligerent credit: a direct attack also counts for the country that
    // carried it out ("Israeli strikes on Gaza" → Israel), at reduced weight.
    // Same story id per attacker, so copies stored under several countries merge.
    const tracked = new Set(TRACKED.map((t) => t.iso3));
    const credit: EventRow[] = [];
    const creditedKey = new Set<string>();
    for (const r of recent) {
      if (r.channel !== 'conflict' || r.severity < 2 || r.sourceType === 'gdacs') continue;
      for (const actor of actorsOf(r.title)) {
        const k = `${actor}|${r.eventKey ?? r.clusterId}`;
        if (actor === r.iso3 || !tracked.has(actor) || creditedKey.has(k)) continue;
        creditedKey.add(k);
        credit.push({ ...r, id: `${r.id}:by:${actor}`, iso3: actor, reliability: r.reliability * ABROAD_CREDIT, rule: `${r.rule}+actor` });
      }
    }
    recent.push(...credit);
    const todayStart = Date.parse(new Date(now).toISOString().slice(0, 10));
    const daily: DailyRow[] = await events().daily(todayStart - 29 * 86400000, todayStart);
    const rowsBy = new Map<string, EventRow[]>();
    for (const r of recent) (rowsBy.get(r.iso3) ?? rowsBy.set(r.iso3, []).get(r.iso3)!).push(r);
    const histBy = new Map<string, Map<string, Map<string, { weight: number; stories: number }>>>();
    for (const d of daily) {
      const h = histBy.get(d.iso3) ?? histBy.set(d.iso3, new Map()).get(d.iso3)!;
      const day = h.get(d.day) ?? h.set(d.day, new Map()).get(d.day)!;
      day.set(d.channel, { weight: d.weight, stories: d.stories });
    }
    const out: CountryScore[] = [];
    for (const c of TRACKED) {
      const s = scoreCountry(c.iso3, rowsBy.get(c.iso3) ?? [], histBy.get(c.iso3) ?? new Map(), now, collectStart);
      latest.set(c.iso3, s);
      out.push(s);
      applyHook?.(s);
    }
    lastRun = now;
    lastDurationMs = Date.now() - started;
    await saveSnapshot(out);
    console.log(`[score] ${METHOD_VERSION} · ${out.length} countries · ${recent.length} events · ${lastDurationMs} ms (${reason})`);
  } catch (err) {
    console.error('[score] run failed', (err as Error).message);
  } finally {
    running = false;
  }
}

// ---- snapshots -----------------------------------------------------------------
// Postgres: every run kept 14 days (history for trends and backtests).
// Always: the latest run in the KV store, restored at boot so scores show at once.
const LATEST_KEY = 'scores:latest:v1';
let snapshotPool: pg.Pool | null = null;
let snapshotKind: 'postgres' | 'kv-only' = 'kv-only';

async function initSnapshots(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) return;
  try {
    const ssl = process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : undefined;
    snapshotPool = new pg.Pool({ connectionString: url, ssl, max: 2, ...PG_TIMEOUTS });
    snapshotPool.on('error', (err) => console.error('[score] idle client error', err.message));
    await snapshotPool.query(`
      CREATE TABLE IF NOT EXISTS score_snapshots (
        ts             TIMESTAMPTZ NOT NULL,
        iso3           TEXT NOT NULL,
        score          SMALLINT NOT NULL,
        level          TEXT NOT NULL,
        method_version TEXT NOT NULL,
        confidence     SMALLINT NOT NULL,
        breakdown      JSONB NOT NULL,
        PRIMARY KEY (iso3, ts)
      );
      CREATE INDEX IF NOT EXISTS score_snapshots_ts ON score_snapshots (ts);
    `);
    snapshotKind = 'postgres';
  } catch (err) {
    console.error('[score] snapshot table unavailable:', (err as Error).message);
    snapshotPool = null;
  }
}

async function saveSnapshot(scores: CountryScore[]): Promise<void> {
  await kvSet(LATEST_KEY, { savedAt: Date.now(), scores });
  if (!snapshotPool) return;
  try {
    const ts = new Date();
    const vals: unknown[] = [];
    const ph = scores.map((s, i) => {
      vals.push(ts, s.iso3, s.score, s.level, METHOD_VERSION, s.breakdown.confidence.value, JSON.stringify({ ...s.breakdown, channels: s.breakdown.channels.map((c) => ({ ...c, evidence: c.evidence.map((e) => e.url ?? e.title) })) }));
      const b = i * 7;
      return `($${b + 1},$${b + 2},$${b + 3},$${b + 4},$${b + 5},$${b + 6},$${b + 7})`;
    });
    await snapshotPool.query(
      `INSERT INTO score_snapshots (ts, iso3, score, level, method_version, confidence, breakdown) VALUES ${ph.join(',')} ON CONFLICT DO NOTHING`,
      vals,
    );
    await snapshotPool.query(`DELETE FROM score_snapshots WHERE ts < now() - interval '14 days'`);
  } catch (err) {
    console.error('[score] snapshot save failed', (err as Error).message);
  }
}

/** Load the last run's scores (call at boot, before serving). */
export async function restoreScores(): Promise<void> {
  const snap = await kvGet<{ savedAt: number; scores: CountryScore[] }>(LATEST_KEY);
  if (!snap?.value?.scores?.length) return;
  for (const s of snap.value.scores) {
    if (!BY_ISO3[s.iso3] || s.breakdown?.methodVersion !== METHOD_VERSION) continue;
    latest.set(s.iso3, s);
    applyHook?.(s);
  }
  lastRun = snap.value.savedAt;
  console.log(`[score] restored ${latest.size} scores from ${new Date(snap.value.savedAt).toISOString()}`);
}

/** Recent snapshot history for one country (Postgres only). */
export async function scoreHistory(iso3: string, hours = 48): Promise<{ ts: number; score: number }[]> {
  if (!snapshotPool) return [];
  const res = await snapshotPool.query(
    `SELECT ts, score FROM score_snapshots WHERE iso3 = $1 AND method_version = $3 AND ts >= now() - ($2 || ' hours')::interval ORDER BY ts`,
    [iso3, String(hours), METHOD_VERSION],
  );
  return res.rows.map((r) => ({ ts: new Date(r.ts).getTime(), score: Number(r.score) }));
}

export async function startScoring(): Promise<void> {
  await initSnapshots();
  let debounce: ReturnType<typeof setTimeout> | null = null;
  // Extracted facts re-classify stories: re-score soon after a burst settles,
  // but not more often than every 2 minutes.
  onEventsChanged(() => {
    if (debounce) return;
    const wait = Math.max(30000, 120000 - (Date.now() - (lastRun ?? 0)));
    debounce = setTimeout(() => {
      debounce = null;
      void runScoring('facts extracted');
    }, wait);
  });
  setTimeout(() => void runScoring('boot'), 20000);
  setInterval(() => void runScoring('schedule'), EVERY_MS);
  setInterval(() => void events().prune().catch(() => {}), 6 * 3600000);
}
