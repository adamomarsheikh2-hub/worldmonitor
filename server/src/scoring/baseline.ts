// Structural baseline (threat score design), 0–100, higher = less stable:
//   0.6 × long-term stability — World Bank Worldwide Governance Indicators
//         "Political Stability and Absence of Violence" (GOV_WGI_PV.EST,
//         about −2.5 … +2.5) rescaled as (2.5 − PV) / 5 × 100. Yearly, CC BY 4.0.
//   0.4 × past conflict — UCDP organized-violence deaths, recent years weighted
//         (ucdp.ts). CC BY 4.0.
// Either part alone is used if the other is missing (neither: the global
// median, marked estimated). Cached for a week.
import { kvGet, kvSet } from '../world/persist';
import { historyFor, ucdpCoverage } from './ucdp';

const W_STABILITY = 0.6;
const W_CONFLICT = 0.4;

const URL = 'https://api.worldbank.org/v2/country/all/indicator/GOV_WGI_PV.EST?format=json&per_page=400&mrnev=1';
// v2: v1 tables were built before legacy rows were skipped (Syria read +1.00).
const KEY = 'baseline:wgi-pv:v2';
const TTL = 7 * 86400000;

export interface Baseline {
  value: number; // 0–100
  pv: number;
  year: string;
}

let table: Record<string, Baseline> = {};
let median = 50;

function setTable(t: Record<string, Baseline>): void {
  table = t;
  const vals = Object.values(t)
    .map((b) => b.value)
    .sort((a, b) => a - b);
  if (vals.length) median = vals[Math.floor(vals.length / 2)];
}

export interface BaselineParts {
  value: number; // combined 0–100
  stability: { value: number; pv: number; year: string } | null;
  conflict: { value: number; deathsPerYear: number; coverage: string } | null;
  /** True when the World Bank has no figure (global median stands in). */
  estimated: boolean;
}

/** Combined baseline for a country, with its two parts. */
export function baselineFor(iso3: string): BaselineParts {
  const b = table[iso3];
  const stability = b ? { value: b.value, pv: b.pv, year: b.year } : null;
  const h = historyFor(iso3);
  const conflict = h ? { value: h.value, deathsPerYear: h.deathsPerYear, coverage: ucdpCoverage() ?? '' } : null;
  // Either part alone when the other is missing; neither → the global median.
  const value =
    stability && conflict
      ? W_STABILITY * stability.value + W_CONFLICT * conflict.value
      : stability?.value ?? conflict?.value ?? median;
  return { value: Math.round(value * 10) / 10, stability, conflict, estimated: !stability };
}

export function baselineStatus() {
  return { countries: Object.keys(table).length, median };
}

// World Bank codes that differ from the app's (Kosovo is UNK here, XKX there).
const WB_TO_APP: Record<string, string> = { XKX: 'UNK' };

async function fetchTable(): Promise<Record<string, Baseline> | null> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 30000);
  try {
    const res = await fetch(URL, { signal: ctrl.signal });
    if (!res.ok) return null;
    const j = (await res.json()) as [unknown, { country?: { id?: string }; countryiso3code: string; value: number | null; date: string }[]];
    const out: Record<string, Baseline> = {};
    for (const r of j[1] ?? []) {
      // Legacy and non-member rows ("Taiwan, China", "Netherlands Antilles")
      // have no World Bank country id but borrow a real-looking ISO3 code
      // (Taiwan is tagged SYR, the Antilles NLD) and would overwrite the real
      // country. Only rows with a country id count; a later row replaces an
      // earlier one for the same code only when it is newer.
      if (!r.country?.id || !r.countryiso3code || r.value == null) continue;
      const code = WB_TO_APP[r.countryiso3code] ?? r.countryiso3code;
      const prev = out[code];
      if (prev && Number(r.date) <= Number(prev.year)) continue;
      const value = Math.max(0, Math.min(100, ((2.5 - r.value) / 5) * 100));
      out[code] = { value: Math.round(value * 10) / 10, pv: r.value, year: r.date };
    }
    return Object.keys(out).length > 100 ? out : null;
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

// A failed fetch is retried with back-off (1, 5, 15, 30, then every 60 min)
// instead of waiting for the daily reload — or forever, on a first boot.
const RETRY_MIN = [1, 5, 15, 30, 60];
let retryN = 0;
let retryTimer: NodeJS.Timeout | null = null;

export async function loadBaselines(): Promise<void> {
  const cached = await kvGet<Record<string, Baseline>>(KEY);
  if (cached?.value) setTable(cached.value);
  if (cached && Date.now() - cached.updatedAt < TTL) return;
  const fresh = await fetchTable();
  if (fresh) {
    retryN = 0;
    if (retryTimer) (clearTimeout(retryTimer), (retryTimer = null));
    setTable(fresh);
    await kvSet(KEY, fresh);
    return;
  }
  if (!cached) console.error('[baseline] World Bank PV.EST unavailable; scores use the estimated median baseline');
  if (!retryTimer) {
    const min = RETRY_MIN[Math.min(retryN++, RETRY_MIN.length - 1)];
    retryTimer = setTimeout(() => {
      retryTimer = null;
      loadBaselines().catch((err) => console.error('[baseline] retry failed', err));
    }, min * 60000);
    retryTimer.unref?.();
  }
}
