// Scoring, tier and tone helpers — ports of the prototype's Component methods.
import { ACTION_TONE } from '../data/uaeData';
import { COUNTRIES, GLOBE_SCORES, SCORE_TIERS } from '../data/countries';
import type { Level, NewsItem, ThemeName, TierKey } from '../types';

/** Fallback tint for countries with no score at all. */
export const NEUTRAL_TINT = '#A9A296';

/** Suggested-action → action-badge CSS class. */
export const ACTCLS: Record<string, string> = {
  Invest: 'act-green',
  Allocate: 'act-teal',
  Partner: 'act-green',
  Contact: 'act-green',
  Monitor: 'act-yellow',
  'Urgent Review': 'act-red',
  Avoid: 'act-red',
};

export function actClass(action: string): string {
  return ACTCLS[action] ?? 'act-navy';
}

/**
 * The action shown in the feed. High-conviction items keep the strong "Invest"
 * call; lower-priority items that still deserve some resources are shown as
 * "Allocate" instead of over-using "Invest".
 */
export function displayAction(n: NewsItem): string {
  if (n.action !== 'Invest') return n.action;
  const important = n.score >= 80 || n.relevance === 'High' || n.tags.includes('high');
  return important ? 'Invest' : 'Allocate';
}

/** News numeric score → tier bucket. */
export function tierFromScore(s: number): TierKey {
  return s >= 85 ? 'green' : s >= 70 ? 'yellow' : 'red';
}

/** Action word → tier tone (for the coloured dot on the country brief). */
export function tone(action: string): TierKey {
  return ACTION_TONE[action] ?? 'green';
}

/** The tier key for a country — from a full profile if present, else the broad globe map. */
export function tierKey(name: string): TierKey | null {
  if (COUNTRIES[name]) return COUNTRIES[name].score;
  return GLOBE_SCORES[name] ?? null;
}

/** Hex tint for a country's dot/marker. */
export function tintHex(name: string): string {
  const k = tierKey(name);
  return k ? SCORE_TIERS[k].tint : NEUTRAL_TINT;
}

// Globe palette per theme (ocean gradient, graticule, sphere stroke, country stroke, unprofiled land).
export const GLOBE_THEME: Record<
  ThemeName,
  { ocean: [string, string, string]; grat: string; sphere: string; stroke: string; land: string }
> = {
  warm: {
    ocean: ['#FBF9F4', '#EDE9E0', '#DED9CD'],
    grat: 'rgba(43,41,37,.07)',
    sphere: 'rgba(43,41,37,.12)',
    stroke: '#F4F1EA',
    land: '#DED8CC',
  },
  navy: {
    ocean: ['#1B2B46', '#121E36', '#0B1322'],
    grat: 'rgba(180,200,235,.09)',
    sphere: 'rgba(180,200,235,.20)',
    stroke: '#0C1526',
    land: '#2A3A55',
  },
};

/** Fill colour for a country path on the globe, given the active theme. */
export function fillFor(name: string, theme: ThemeName): string {
  const k = tierKey(name);
  if (!k) return GLOBE_THEME[theme].land;
  const t = SCORE_TIERS[k];
  // Profiled countries get the saturated tint; broad-map countries get the soft tint.
  return COUNTRIES[name] ? t.tint : t.soft;
}

/** Level word → strip score used in the news modal. */
export function levelScore(level: Level): number {
  return level === 'High' ? 92 : level === 'Medium' ? 68 : 38;
}

/** Tone class for a metric value (risk is inverted vs deal). */
export function toneCls(metric: 'deal' | 'risk', val: Level): string {
  if (metric === 'deal') {
    return val === 'High' ? 'tone-good' : val === 'Medium' ? 'tone-mid' : 'tone-bad';
  }
  return val === 'Low' ? 'tone-good' : val === 'Medium' ? 'tone-mid' : 'tone-bad';
}

export interface ChartGeometry {
  points: string;
  dotStart: { x: string; y: string };
  dotEnd: { x: string; y: string };
  gridlines: { y: number }[];
}

/** Build the thin line-chart geometry from a series (matches the prototype's _chart). */
export function chartGeometry(arr: number[]): ChartGeometry {
  const W = 600;
  const H = 168;
  const l = 12;
  const r = 12;
  const top = 20;
  const bot = 34;
  const pw = W - l - r;
  const ph = H - top - bot;
  const min = Math.min(...arr);
  const max = Math.max(...arr);
  const span = max - min || 1;
  const pts = arr.map((v, i) => {
    const x = l + (i / (arr.length - 1)) * pw;
    const y = top + (1 - (v - min) / span) * ph;
    return [x, y] as const;
  });
  return {
    points: pts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' '),
    dotStart: { x: pts[0][0].toFixed(1), y: pts[0][1].toFixed(1) },
    dotEnd: { x: pts[pts.length - 1][0].toFixed(1), y: pts[pts.length - 1][1].toFixed(1) },
    gridlines: [{ y: top }, { y: top + ph / 2 }, { y: top + ph }],
  };
}

/** Action-dot hex for the country brief pill. */
export function actionDotHex(action: string): string {
  const map: Record<TierKey, string> = { green: '#5E8C70', yellow: '#C2A04E', red: '#BB755D' };
  return map[tone(action)];
}
