// Short-term prediction layer (spec §6). Real versions of these models are
// trained on licensed legislative and migration data. Without that data we ship
// a transparent, tunable heuristic over the classified policy events:
//
//   6.3 Policy Passage — pending (not yet enacted) policies of note.
//
// No passage probability or enactment date is estimated: without legislative
// data there is no basis for one, so both are null (the UI should hide them)
// and the list is ordered by policy impact and recency instead.
import type { PolicyEvent } from '../providers/policy';

// ---- 6.3 Policy Passage -------------------------------------------------
export interface PolicyPassage {
  country: string;
  title: string;
  policyType: string;
  /** Stage as reported: Proposed / Committee / Unclear. */
  stage: string;
  source: string;
  url?: string;
  publishedMs: number;
  /** Always null: no passage model (kept for API shape; hide in the UI). */
  probability: number | null;
  /** Always null: no enactment-date model. */
  estimatedEnactment: string | null;
}

/** Most significant pending (not-yet-enacted) policies, by impact then recency. */
export function predictPolicyPassage(events: PolicyEvent[]): PolicyPassage[] {
  return events
    .filter((e) => e.severity !== 'Enacted' && e.policyType !== 'Other')
    .sort((a, b) => Math.abs(b.riskDelta) - Math.abs(a.riskDelta) || b.publishedMs - a.publishedMs)
    .slice(0, 6)
    .map((e) => ({
      country: e.country,
      title: e.title,
      policyType: e.policyType,
      stage: e.severity,
      source: e.source,
      url: e.url,
      publishedMs: e.publishedMs,
      probability: null,
      estimatedEnactment: null,
    }));
}
