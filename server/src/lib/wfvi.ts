// Wealth Flight Vulnerability Index (spec §5.1). A live, stateful 0-100 score
// per country estimating the likelihood of capital leaving. Composite of four
// weighted sub-scores:
//
//   WFVI = 0.40·PolicyRisk + 0.25·SocialSentiment + 0.20·CorporateRestructuring
//        + 0.15·MacroStability
//
// Plus the spec's alert thresholds and velocity detection (rate-of-change).
// State (previous score + recorded daily history) is held per country in memory
// so we can compute Δ and draw the trend line. The history holds only readings
// this app actually computed (one per UTC day); ingest saves it with the
// snapshot so it survives restarts. No points are invented: a new country
// starts with a one-point history and its trend builds up day by day.
import type { CountryConfig } from '../data/countries';
import type { NewsItem } from '../types';
import type { PolicyEvent } from '../providers/policy';
import type { GdeltSignal } from '../providers/gdelt';

export type AlertLevel = 'Low' | 'Medium' | 'High' | 'Critical';

export interface SubScores {
  policyRisk: number;
  socialSentiment: number;
  corporateRestructuring: number;
  macroStability: number;
}

export interface WfviResult {
  country: string;
  tier: number;
  wfvi: number;
  previous: number | null;
  delta: number;
  alertLevel: AlertLevel;
  velocityTriggered: boolean;
  sub: SubScores;
  weights: SubScores;
  justification: string;
  drivers: string[];
  trend: number[];
}

export interface Alert {
  id: string;
  country: string;
  tier: number;
  level: Exclude<AlertLevel, 'Low'>;
  wfvi: number;
  delta: number;
  velocity: boolean;
  justification: string;
  ts: number;
}

const WEIGHTS: SubScores = {
  policyRisk: 0.4,
  socialSentiment: 0.25,
  corporateRestructuring: 0.2,
  macroStability: 0.15,
};

const clamp = (n: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, n));
const has = (h: string, terms: string[]) => terms.some((t) => h.includes(t));

const FLIGHT_TERMS = [
  'relocat',
  'emigrat',
  'leave',
  'leaving',
  'exodus',
  'flee',
  'flight',
  'move abroad',
  'quit',
  'golden visa',
  'non-dom',
  'capital flight',
  'depart',
];
const CORP_TERMS = [
  'spv',
  'offshore',
  'restructur',
  'holding company',
  'incorporat',
  'dissolv',
  'wind down',
  'redomicil',
  'director',
  'liquidat',
  'shell company',
  'trust',
];

// ---- Per-country live state --------------------------------------------
interface CountryState {
  history: { t: number; wfvi: number }[];
  last: number | null;
  lastT: number | null;
}
const state = new Map<string, CountryState>();

const DAY_MS = 86_400_000;
const HISTORY_DAYS = 365;
/** Restored previous readings older than this are not used for Δ / velocity. */
const PREV_MAX_AGE_MS = 90 * 60 * 1000;

/** Recorded history, for the ingest snapshot. */
export function wfviHistorySnapshot(): Record<string, { history: { t: number; wfvi: number }[]; last: number | null; lastT: number | null }> {
  return Object.fromEntries(state);
}

/** Load recorded history saved by `wfviHistorySnapshot` (call once at boot). */
export function restoreWfviHistory(saved: ReturnType<typeof wfviHistorySnapshot> | undefined): void {
  for (const [name, st] of Object.entries(saved ?? {})) {
    if (!Array.isArray(st?.history)) continue;
    state.set(name, {
      history: st.history.filter((p) => Number.isFinite(p?.t) && Number.isFinite(p?.wfvi)).slice(-HISTORY_DAYS),
      last: st.last ?? null,
      lastT: st.lastT ?? null,
    });
  }
}

/** Recorded daily readings for a country (oldest first); empty if none. */
export function wfviTrend(country: string): number[] {
  return (state.get(country)?.history ?? []).map((p) => p.wfvi);
}

// ---- Sub-score computations --------------------------------------------

function computePolicyRisk(country: CountryConfig, events: PolicyEvent[], now: number): number {
  let score = country.baseVulnerability;
  for (const e of events) {
    const ageDays = Math.max(0, (now - e.publishedMs) / 86400000);
    const recency = Math.exp((-Math.LN2 * ageDays) / 90); // 90-day half-life (spec)
    score += e.riskDelta * recency;
  }
  return clamp(Math.round(score));
}

function computeSocialSentiment(country: CountryConfig, news: NewsItem[]): number {
  if (news.length === 0) return clamp(country.baseVulnerability * 0.6 + 20);
  let neg = 0;
  for (const n of news) {
    const h = ` ${n.headline.toLowerCase()} `;
    if (n.tags.includes('risk') || has(h, FLIGHT_TERMS)) neg += 1;
  }
  const negRatio = neg / news.length;
  // No wealth-flow bias: the flow directions in data/countries.ts are
  // unsourced, so the score rests on the news only.
  return clamp(Math.round(38 + negRatio * 55));
}

function computeCorporate(country: CountryConfig, news: NewsItem[]): number {
  let signals = 0;
  for (const n of news) {
    const h = ` ${n.headline.toLowerCase()} `;
    if (has(h, CORP_TERMS)) signals += 1;
  }
  const structureBias = country.tier === 3 ? 10 : 0; // SPV hubs run hotter here
  return clamp(Math.round(34 + signals * 8 + structureBias));
}

function computeMacro(country: CountryConfig, gdelt: GdeltSignal | null): number {
  if (gdelt) return clamp(gdelt.instability);
  // Fallback when GDELT is unavailable: a baseline from structural pressure.
  return clamp(Math.round(country.baseVulnerability * 0.5 + 25));
}

// ---- Alert level + velocity --------------------------------------------

function alertFor(wfvi: number, delta: number): { level: AlertLevel; velocity: boolean } {
  // Velocity thresholds (spec §5.1 / §5.2). Our cadence is ~30 min, so Δ is
  // measured against the previous cycle.
  const velCritical = delta > 20;
  const velHigh = delta > 15;
  const velMedium = delta > 10;
  if (wfvi > 90 && velCritical) return { level: 'Critical', velocity: true };
  if (wfvi >= 70 || velHigh) return { level: 'High', velocity: velHigh && wfvi < 70 };
  if (wfvi >= 40 || velMedium) return { level: 'Medium', velocity: velMedium && wfvi < 40 };
  return { level: 'Low', velocity: false };
}

function buildJustification(
  country: CountryConfig,
  sub: SubScores,
  events: PolicyEvent[],
  level: AlertLevel,
): { justification: string; drivers: string[] } {
  const ranked: [string, number][] = [
    ['policy risk', sub.policyRisk],
    ['social sentiment', sub.socialSentiment],
    ['corporate restructuring', sub.corporateRestructuring],
    ['macro instability', sub.macroStability],
  ];
  ranked.sort((a, b) => b[1] - a[1]);
  const drivers = ranked.map(([label, v]) => `${label} ${v}`);
  const topPolicy = events.find((e) => e.policyType === 'Tax Increase' || e.policyType === 'Capital Control');
  const lead =
    level === 'Low'
      ? `${country.name} is stable`
      : `${country.name} flight risk is ${level.toLowerCase()}`;
  const because = topPolicy
    ? `${topPolicy.policyType.toLowerCase()} (${topPolicy.severity.toLowerCase()})${topPolicy.segment ? ` targeting ${topPolicy.segment.toLowerCase()}` : ''}`
    : `${ranked[0][0]} leading at ${ranked[0][1]}`;
  return { justification: `${lead} — driven by ${because}.`, drivers };
}

// ---- Public API ---------------------------------------------------------

export function computeWfvi(
  country: CountryConfig,
  news: NewsItem[],
  events: PolicyEvent[],
  gdelt: GdeltSignal | null,
  now = Date.now(),
): WfviResult {
  const sub: SubScores = {
    policyRisk: computePolicyRisk(country, events, now),
    socialSentiment: computeSocialSentiment(country, news),
    corporateRestructuring: computeCorporate(country, news),
    macroStability: computeMacro(country, gdelt),
  };

  const wfvi = clamp(
    Math.round(
      WEIGHTS.policyRisk * sub.policyRisk +
        WEIGHTS.socialSentiment * sub.socialSentiment +
        WEIGHTS.corporateRestructuring * sub.corporateRestructuring +
        WEIGHTS.macroStability * sub.macroStability,
    ),
  );

  const st = state.get(country.name) ?? { history: [], last: null, lastT: null };
  // A previous reading restored from a snapshot taken long ago is not a
  // cycle-to-cycle change, so it does not count for Δ / velocity.
  const previous = st.last != null && st.lastT != null && now - st.lastT <= PREV_MAX_AGE_MS ? st.last : null;
  const delta = previous == null ? 0 : wfvi - previous;
  const { level, velocity } = alertFor(wfvi, delta);
  const { justification, drivers } = buildJustification(country, sub, events, level);

  // Trend: one recorded reading per UTC day (the day's latest value).
  const day = Math.floor(now / DAY_MS);
  const tail = st.history[st.history.length - 1];
  if (tail && Math.floor(tail.t / DAY_MS) === day) st.history[st.history.length - 1] = { t: now, wfvi };
  else st.history.push({ t: now, wfvi });
  if (st.history.length > HISTORY_DAYS) st.history = st.history.slice(-HISTORY_DAYS);
  st.last = wfvi;
  st.lastT = now;
  state.set(country.name, st);

  const trend = st.history.map((p) => p.wfvi);

  return {
    country: country.name,
    tier: country.tier,
    wfvi,
    previous,
    delta,
    alertLevel: level,
    velocityTriggered: velocity,
    sub,
    weights: WEIGHTS,
    justification,
    drivers,
    trend,
  };
}

/** Derive the active alert list (Medium and above) from computed WFVI results. */
export function deriveAlerts(results: WfviResult[], now = Date.now()): Alert[] {
  return results
    .filter((r) => r.alertLevel !== 'Low')
    .map((r) => ({
      id: `${r.country}-${r.alertLevel}-${Math.round(r.wfvi)}`,
      country: r.country,
      tier: r.tier,
      level: r.alertLevel as Exclude<AlertLevel, 'Low'>,
      wfvi: r.wfvi,
      delta: r.delta,
      velocity: r.velocityTriggered,
      justification: r.justification,
      ts: now,
    }))
    .sort((a, b) => {
      const order = { Critical: 3, High: 2, Medium: 1 } as const;
      return order[b.level] - order[a.level] || b.wfvi - a.wfvi;
    });
}

/** Map a WFVI score to the frontend traffic-light tier used to tint the globe. */
export function wfviTier(wfvi: number): 'red' | 'yellow' | 'green' {
  // Higher WFVI = higher flight risk = "hotter". Red for high-alert countries.
  if (wfvi >= 70) return 'red';
  if (wfvi >= 40) return 'yellow';
  return 'green';
}
