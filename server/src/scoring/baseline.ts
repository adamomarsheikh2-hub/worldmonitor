// Structural baseline (threat score design): the World Bank Worldwide
// Governance Indicators "Political Stability and Absence of Violence"
// estimate (GOV_WGI_PV.EST, roughly −2.5 … +2.5), rescaled to 0–100 as
// (2.5 − PV) / 5 × 100 — higher means less stable. Published yearly; cached
// for a week. World Bank open data, CC BY 4.0.
import { kvGet, kvSet } from '../world/persist';

const URL = 'https://api.worldbank.org/v2/country/all/indicator/GOV_WGI_PV.EST?format=json&per_page=400&mrnev=1';
const KEY = 'baseline:wgi-pv:v1';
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

/** Baseline for a country; `estimated` when the World Bank has no figure (global median used). */
export function baselineFor(iso3: string): Baseline & { estimated: boolean } {
  const b = table[iso3];
  return b ? { ...b, estimated: false } : { value: median, pv: NaN, year: '', estimated: true };
}

export function baselineStatus() {
  return { countries: Object.keys(table).length, median };
}

async function fetchTable(): Promise<Record<string, Baseline> | null> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 30000);
  try {
    const res = await fetch(URL, { signal: ctrl.signal });
    if (!res.ok) return null;
    const j = (await res.json()) as [unknown, { countryiso3code: string; value: number | null; date: string }[]];
    const out: Record<string, Baseline> = {};
    for (const r of j[1] ?? []) {
      if (!r.countryiso3code || r.value == null) continue;
      const value = Math.max(0, Math.min(100, ((2.5 - r.value) / 5) * 100));
      out[r.countryiso3code] = { value: Math.round(value * 10) / 10, pv: r.value, year: r.date };
    }
    return Object.keys(out).length > 100 ? out : null;
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

export async function loadBaselines(): Promise<void> {
  const cached = await kvGet<Record<string, Baseline>>(KEY);
  if (cached?.value) setTable(cached.value);
  if (cached && Date.now() - cached.updatedAt < TTL) return;
  const fresh = await fetchTable();
  if (fresh) {
    setTable(fresh);
    await kvSet(KEY, fresh);
  } else if (!cached) {
    console.error('[baseline] World Bank PV.EST unavailable; scores use the estimated median baseline');
  }
}
