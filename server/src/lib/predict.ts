// Short-term prediction layer (spec §6). Real versions of these models are
// gradient-boosted / sequence models trained on licensed Henley migration and
// UNCTAD bilateral-flow data. Without that data we ship transparent, tunable
// heuristics that consume the live WFVI + classified policy events:
//
//   6.1 Capital Destination  — where an outflow country's capital is likely to
//                              go, and Abu Dhabi's competitive position.
//   6.2 Family Office Expansion — propensity of tracked entities to expand into
//                              the MENA region (the Target List).
//   6.3 Policy Passage        — probability a proposed policy is enacted.
import { COUNTRY_BY_NAME } from '../data/countries';
import type { PolicyEvent } from '../providers/policy';
import type { WfviResult } from './wfvi';

const clamp = (n: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, n));
const ABU_DHABI = 'Abu Dhabi (UAE)';

// ---- 6.1 Capital Destination -------------------------------------------
// Base destination affinities per origin, reflecting observed millionaire
// migration corridors. Normalised to 100 after an Abu Dhabi competitiveness
// boost.
const DEST_AFFINITY: Record<string, Record<string, number>> = {
  'United Kingdom': { [ABU_DHABI]: 26, 'United States': 15, Switzerland: 12, Italy: 12, Singapore: 8, Monaco: 9, Portugal: 6, Other: 12 },
  China: { Singapore: 26, [ABU_DHABI]: 19, 'United States': 15, 'Hong Kong': 8, Canada: 8, Japan: 6, Other: 18 },
  India: { [ABU_DHABI]: 31, 'United States': 17, Singapore: 12, 'United Kingdom': 8, Australia: 8, Other: 24 },
  France: { Switzerland: 22, [ABU_DHABI]: 15, Italy: 14, Belgium: 10, 'United States': 8, Portugal: 8, Other: 23 },
  Germany: { Switzerland: 24, [ABU_DHABI]: 15, 'United States': 12, Austria: 10, Italy: 8, Other: 31 },
  'Hong Kong': { Singapore: 30, [ABU_DHABI]: 18, 'United Kingdom': 12, Canada: 8, 'United States': 8, Other: 24 },
};
const DEFAULT_AFFINITY: Record<string, number> = {
  [ABU_DHABI]: 22,
  'United States': 18,
  Singapore: 14,
  Switzerland: 12,
  'United Kingdom': 8,
  Other: 26,
};

export interface DestinationShare {
  name: string;
  probability: number;
}
export interface CapitalDestination {
  origin: string;
  destinations: DestinationShare[];
  abuDhabi: { probability: number; rank: number };
}

/** Predict where an outflow country's capital is most likely to move. */
export function predictCapitalDestination(origin: string, wfvi: number): CapitalDestination {
  const base = { ...(DEST_AFFINITY[origin] ?? DEFAULT_AFFINITY) };
  // Abu Dhabi's pull scales with how acute the origin's flight risk is (higher
  // WFVI => more capital in motion => more competitive opportunity for AD).
  base[ABU_DHABI] = (base[ABU_DHABI] ?? 15) * (1 + (wfvi - 50) / 200);

  const total = Object.values(base).reduce((s, v) => s + v, 0);
  const shares = Object.entries(base)
    .map(([name, v]) => ({ name, probability: Math.round((v / total) * 100) }))
    .sort((a, b) => b.probability - a.probability);

  const rank = shares.findIndex((s) => s.name === ABU_DHABI) + 1;
  const abuDhabi = shares.find((s) => s.name === ABU_DHABI);
  return {
    origin,
    destinations: shares.filter((s) => s.name !== 'Other').slice(0, 6),
    abuDhabi: { probability: abuDhabi?.probability ?? 0, rank: rank || shares.length },
  };
}

// ---- 6.3 Policy Passage -------------------------------------------------
export interface PolicyPassage {
  country: string;
  title: string;
  policyType: string;
  probability: number;
  estimatedEnactment: string;
}

function enactmentEstimate(e: PolicyEvent): string {
  if (e.severity === 'Enacted') return 'In force';
  if (e.severity === 'Committee') return e.passageProb >= 60 ? '~3-6 months' : '~6-12 months';
  return e.passageProb >= 50 ? '~6-12 months' : '12+ months / uncertain';
}

/** Most significant pending (not-yet-enacted) policies, ranked by passage odds × impact. */
export function predictPolicyPassage(events: PolicyEvent[]): PolicyPassage[] {
  return events
    .filter((e) => e.severity !== 'Enacted' && e.policyType !== 'Other')
    .map((e) => ({
      country: e.country,
      title: e.title,
      policyType: e.policyType,
      probability: e.passageProb,
      estimatedEnactment: enactmentEstimate(e),
    }))
    .sort((a, b) => b.probability - a.probability)
    .slice(0, 6);
}

// ---- 6.2 Family Office Expansion / Target List --------------------------
// Illustrative curated roster (no free entity-level API — the spec sources this
// from FINTRX / PitchBook). Flight-risk & expansion-propensity scores are then
// computed live from each entity's home-country WFVI.
interface TargetSeed {
  name: string;
  type: 'Family Office' | 'UHNWI' | 'Corporation';
  note: string;
}
const TARGET_SEEDS: Record<string, TargetSeed[]> = {
  'United Kingdom': [
    { name: 'Mayfair Single Family Office', type: 'Family Office', note: 'Non-dom principal; reviewing UK residency' },
    { name: 'City hedge-fund founder', type: 'UHNWI', note: 'Publicly weighing relocation post-CGT changes' },
    { name: 'London property dynasty', type: 'Family Office', note: 'Restructuring UK SPVs' },
  ],
  China: [
    { name: 'Shenzhen tech founder office', type: 'Family Office', note: 'Establishing offshore holding structure' },
    { name: 'Mainland industrial UHNWI', type: 'UHNWI', note: 'Diversifying assets out of RMB' },
  ],
  India: [
    { name: 'Mumbai promoter family office', type: 'Family Office', note: 'GIFT City + DIFC dual setup' },
    { name: 'Bengaluru tech UHNWI', type: 'UHNWI', note: 'Golden Visa applicant' },
  ],
  France: [
    { name: 'Paris luxury-goods heir', type: 'UHNWI', note: 'Exploring Swiss / UAE residency' },
    { name: 'Lyon industrial family office', type: 'Family Office', note: 'Foundation restructuring' },
  ],
  Germany: [
    { name: 'Mittelstand family office', type: 'Family Office', note: 'Single-family office reviewing domicile' },
    { name: 'Munich tech UHNWI', type: 'UHNWI', note: 'Inheritance-tax planning abroad' },
  ],
  'Hong Kong': [
    { name: 'HK trading family office', type: 'Family Office', note: 'Redomiciling to Singapore / ADGM' },
  ],
};

export interface TargetEntity {
  name: string;
  type: string;
  country: string;
  tier: number;
  flightRisk: number;
  expansionPropensity: number;
  note: string;
}

function jitter(name: string): number {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) | 0;
  return ((h >>> 0) % 12) - 6; // -6..+5
}

/** Rank tracked entities by Flight Risk / Expansion Propensity (spec §5.3 / §6.2). */
export function buildTargetList(results: WfviResult[]): TargetEntity[] {
  const wfviByCountry = new Map(results.map((r) => [r.country, r]));
  const out: TargetEntity[] = [];
  for (const [country, seeds] of Object.entries(TARGET_SEEDS)) {
    const r = wfviByCountry.get(country);
    const cfg = COUNTRY_BY_NAME[country];
    if (!r) continue;
    const dest = predictCapitalDestination(country, r.wfvi);
    const uaePull = dest.abuDhabi.probability; // AD competitiveness for this origin
    for (const s of seeds) {
      const j = jitter(s.name);
      const flightRisk = clamp(Math.round(r.wfvi * 0.7 + 20 + j));
      const expansionPropensity = clamp(Math.round(r.wfvi * 0.4 + uaePull * 0.8 + 15 + j));
      out.push({
        name: s.name,
        type: s.type,
        country,
        tier: cfg?.tier ?? 1,
        flightRisk,
        expansionPropensity,
        note: s.note,
      });
    }
  }
  return out.sort((a, b) => b.flightRisk - a.flightRisk).slice(0, 12);
}
