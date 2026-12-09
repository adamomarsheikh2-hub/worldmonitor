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
import type { PolicyEvent } from '../providers/policy';
import type { WfviResult } from './wfvi';

const ABU_DHABI = 'UAE';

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

/**
 * Predict where an outflow country's capital is most likely to move, using
 * observed migration-corridor affinities. Abu Dhabi is one destination among
 * many and is ranked on the same honest basis — no home-market thumb on the
 * scale.
 */
export function predictCapitalDestination(origin: string): CapitalDestination {
  const base = { ...(DEST_AFFINITY[origin] ?? DEFAULT_AFFINITY) };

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

// ---- 6.2 Target list ---------------------------------------------------
// Removed: the previous roster was illustrative (made-up family offices). A
// real one needs a licensed entity dataset; until then the list stays empty.
export interface TargetEntity {
  name: string;
  type: string;
  country: string;
  tier: number;
  flightRisk: number;
  expansionPropensity: number;
  note: string;
}

export function buildTargetList(_results: WfviResult[]): TargetEntity[] {
  return [];
}
