// Wealth Flight Vulnerability Index (spec §5.1). A live, stateful 0-100 score
// per country estimating the likelihood of capital leaving. Composite of four
// weighted sub-scores:
//
//   WFVI = 0.40·PolicyRisk + 0.25·SocialSentiment + 0.20·CorporateRestructuring
//        + 0.15·MacroStability
//
// Plus the spec's alert thresholds and velocity detection (rate-of-change).
// State (previous score + rolling history) is held per country in memory so we
// can compute Δ and render the 12-month trend line.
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

/** Deterministic seed trend (11 monthly points) converging on the current score. */
function seedTrend(country: string, current: number): number[] {
  let h = 2166136261;
  for (let i = 0; i < country.length; i++) h = (h ^ country.charCodeAt(i)) * 16777619;
  const rand = () => {
    h ^= h << 13;
    h ^= h >> 17;
    h ^= h << 5;
    return ((h >>> 0) % 1000) / 1000;
  };
  const pts: number[] = [];
  let v = clamp(current - 12 + rand() * 8);
  for (let i = 0; i < 11; i++) {
    v = clamp(v + (rand() - 0.45) * 9);
    pts.push(Math.round(v));
  }
  // Pull the tail toward the true current value.
  pts.push(Math.round(current));
  return pts;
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
  const flowBias = country.wealth.flowDir === 'outflow' ? 12 : country.wealth.flowDir === 'inflow' ? -12 : 0;
  return clamp(Math.round(38 + negRatio * 55 + flowBias));
}

function computeCorporate(country: CountryConfig, news: NewsItem[]): number {
  let signals = 0;
  for (const n of news) {
    const h = ` ${n.headline.toLowerCase()} `;
    if (has(h, CORP_TERMS)) signals += 1;
  }
  const flowBias = country.wealth.flowDir === 'outflow' ? 10 : country.wealth.flowDir === 'inflow' ? -8 : 0;
  const structureBias = country.tier === 3 ? 10 : 0; // SPV hubs run hotter here
  return clamp(Math.round(34 + signals * 8 + flowBias + structureBias));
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
  const previous = st.last;
  const delta = previous == null ? 0 : wfvi - previous;
  const { level, velocity } = alertFor(wfvi, delta);
  const { justification, drivers } = buildJustification(country, sub, events, level);

  // Trend: seed on first observation, then append live points.
  if (st.history.length === 0) {
    st.history = seedTrend(country.name, wfvi).map((v, i) => ({ t: now - (11 - i) * 2.63e9, wfvi: v }));
  } else {
    st.history.push({ t: now, wfvi });
    if (st.history.length > 60) st.history = st.history.slice(-60);
  }
  st.last = wfvi;
  st.lastT = now;
  state.set(country.name, st);

  const trend = st.history.slice(-24).map((p) => p.wfvi);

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
