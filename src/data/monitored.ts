// Frontend metadata for every jurisdiction the intelligence backend monitors,
// so any of them can be opened in the country view even without a full static
// dossier fixture. The 7 legacy countries also live in src/data/countries.ts
// (with opportunities / snapshot / relationships); those take precedence when
// present. Names match both the server registry and the topojson feature names.
import type { TierKey } from '../types';

export interface MonitoredMeta {
  code: string;
  region: string;
  tier: number;
  tagline: string;
}

export const MONITORED: Record<string, MonitoredMeta> = {
  'United Arab Emirates': { code: 'ARE', region: 'Middle East', tier: 0, tagline: 'Home base — the destination for global wealth in motion' },
  'United Kingdom': { code: 'GBR', region: 'Europe', tier: 1, tagline: 'Primary outflow market — non-dom reform driving wealth migration' },
  China: { code: 'CHN', region: 'Asia-Pacific', tier: 1, tagline: 'Primary outflow market — capital flight under policy pressure' },
  India: { code: 'IND', region: 'Asia-Pacific', tier: 1, tagline: 'Outflow market — UHNWI migration via the Gulf corridor' },
  France: { code: 'FRA', region: 'Europe', tier: 1, tagline: 'Outflow market — taxation-driven wealth mobility' },
  Germany: { code: 'DEU', region: 'Europe', tier: 1, tagline: 'Outflow market — family-office domicile shifts' },
  'United States of America': { code: 'USA', region: 'North America', tier: 2, tagline: 'Competitor hub — the largest wealth pool and inflow magnet' },
  Switzerland: { code: 'CHE', region: 'Europe', tier: 2, tagline: 'Competitor hub — established wealth-management centre' },
  Singapore: { code: 'SGP', region: 'Asia-Pacific', tier: 2, tagline: 'Competitor hub — VCC and family-office inflows' },
  Italy: { code: 'ITA', region: 'Europe', tier: 2, tagline: 'Competitor hub — flat-tax regime attracting inflows' },
  'Saudi Arabia': { code: 'SAU', region: 'Middle East', tier: 2, tagline: 'Regional competitor — Vision 2030 capital magnet' },
  Luxembourg: { code: 'LUX', region: 'Europe', tier: 3, tagline: 'SPV & fund-domiciliation jurisdiction' },
  Ireland: { code: 'IRL', region: 'Europe', tier: 3, tagline: 'Section 110 SPV & holding-company jurisdiction' },
  Netherlands: { code: 'NLD', region: 'Europe', tier: 3, tagline: 'Holding-company & SPV jurisdiction' },
  'Hong Kong': { code: 'HKG', region: 'Asia-Pacific', tier: 3, tagline: 'Asia-Pacific holding centre — capital in transition' },
};

export const MONITORED_NAMES = Object.keys(MONITORED);

export function isMonitored(name: string): boolean {
  return name in MONITORED;
}

/** Map a WFVI score to the header accent tier (higher flight risk = hotter). */
export function wfviTierKey(wfvi: number): TierKey {
  if (wfvi >= 70) return 'red';
  if (wfvi >= 40) return 'yellow';
  return 'green';
}
