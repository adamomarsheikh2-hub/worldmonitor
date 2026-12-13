// Short-term prediction layer (spec §6). Real versions of these models are
// trained on licensed legislative and migration data. Without that data we ship
// a transparent, tunable heuristic over the classified policy events:
//
//   6.3 Policy Passage — probability a proposed policy is enacted.
import type { PolicyEvent } from '../providers/policy';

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
