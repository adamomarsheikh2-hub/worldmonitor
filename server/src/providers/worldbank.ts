// World Bank Open Data provider (keyless JSON). Real GDP, GDP growth and FDI.
import type { EconStats } from '../types';

const INDICATORS = {
  GDP: 'NY.GDP.MKTP.CD', // GDP (current US$)
  'GDP Growth': 'NY.GDP.MKTP.KD.ZG', // GDP growth (annual %)
  'FDI Inflow': 'BX.KLT.DINV.CD.WD', // FDI net inflows (current US$)
} as const;

function fmtUsd(v: number): string {
  if (v >= 1e12) return `$${(v / 1e12).toFixed(2)}T`;
  const b = v / 1e9;
  return b >= 100 ? `$${Math.round(b)}B` : `$${b.toFixed(1)}B`;
}

function fmtPct(v: number): string {
  return `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`;
}

async function fetchIndicator(iso3: string, indicator: string): Promise<{ value: number; year: string } | null> {
  const code = iso3 === 'UNK' ? 'XKX' : iso3; // Kosovo: the World Bank uses XKX
  const url = `https://api.worldbank.org/v2/country/${code}/indicator/${indicator}?format=json&mrv=1`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    const json = (await res.json()) as unknown;
    // Shape: [meta, [{ value, date }, ...]]
    if (!Array.isArray(json) || !Array.isArray(json[1])) return null;
    const row = json[1][0] as { value: number | null; date?: string } | undefined;
    return row && typeof row.value === 'number' ? { value: row.value, year: String(row.date ?? '') } : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetch the real, formatted econ stats for one country. Each stat `K` comes with
 * `K year` (the World Bank data year) so the UI can show source and vintage.
 */
export async function fetchEconomics(iso3: string): Promise<EconStats> {
  const [gdp, growth, fdi] = await Promise.all([
    fetchIndicator(iso3, INDICATORS.GDP),
    fetchIndicator(iso3, INDICATORS['GDP Growth']),
    fetchIndicator(iso3, INDICATORS['FDI Inflow']),
  ]);

  const out: EconStats = {};
  if (gdp != null) {
    out.GDP = fmtUsd(gdp.value);
    out['GDP year'] = gdp.year;
  }
  if (growth != null) {
    out['GDP Growth'] = fmtPct(growth.value);
    out['GDP Growth year'] = growth.year;
  }
  if (fdi != null && fdi.value > 0) {
    out['FDI Inflow'] = fmtUsd(fdi.value);
    out['FDI Inflow year'] = fdi.year;
  }
  return out;
}
