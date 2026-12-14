// Regulatory & policy tracking (spec §4.2). Detects the legislative / tax
// changes that drive wealth flight and runs each through a heuristic version of
// the spec's NLP policy pipeline:
//   1. Policy classification (tax increase / regulatory tightening / capital
//      control / tax relief)
//   2. Severity assessment (proposed vs. committee vs. enacted)
//   3. Affected wealth segment (non-doms, capital gains, inheritance, corporate)
//   4. Stage weight (internal input to the Policy Risk sub-score only)
//
// No passage probability is published: there is no model or data behind one,
// so `passageProb` is null. Anything the keywords can't place is reported as
// such ('Other' type, 'Unclear' stage, empty segment) rather than guessed.
//
// Official source: the UK Parliament Bills API (keyless JSON) for the #1
// outflow country. Everywhere else, targeted Google-News policy queries.
import { fetchNews } from './googleNews';
import type { CountryConfig } from '../data/countries';
import { parseUtc } from '../lib/time';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export type PolicyType =
  | 'Tax Increase'
  | 'Capital Control'
  | 'Regulatory Tightening'
  | 'Tax Relief'
  | 'Other';

export type PolicySeverity = 'Proposed' | 'Committee' | 'Enacted' | 'Unclear';

export interface PolicyEvent {
  country: string;
  date: string;
  publishedMs: number;
  source: string;
  title: string;
  url?: string;
  policyType: PolicyType;
  severity: PolicySeverity;
  /** Affected wealth segment, or '' when the headline names none. */
  segment: string;
  /** Always null: no passage-probability model exists (the UI should hide it). */
  passageProb: number | null;
  /** Signed contribution to Policy Risk: adverse policy > 0, relief < 0. */
  riskDelta: number;
}

const has = (h: string, terms: string[]) => terms.some((t) => h.includes(t));

function classifyType(h: string): PolicyType {
  if (
    has(h, [
      'non-dom',
      'wealth tax',
      'tax rise',
      'tax increase',
      'raise tax',
      'higher tax',
      'tax hike',
      'levy',
      'surcharge',
      'inheritance tax',
      'capital gains',
      'exit tax',
      'windfall',
    ])
  )
    return 'Tax Increase';
  if (has(h, ['capital control', 'forex control', 'outflow ban', 'restrict capital', 'currency control']))
    return 'Capital Control';
  if (
    has(h, [
      'crackdown',
      'compliance',
      'beneficial ownership',
      'anti-money',
      ' aml',
      'disclosure',
      'scrutiny',
      'tighten',
      'licensing',
      'sanction',
      'register',
      'reporting requirement',
    ])
  )
    return 'Regulatory Tightening';
  if (
    has(h, [
      'tax cut',
      'flat tax',
      'tax break',
      'tax relief',
      'incentive',
      'exemption',
      'golden visa',
      'attract wealth',
      'non-dom regime',
      'lure',
      'lower tax',
    ])
  )
    return 'Tax Relief';
  // A generic policy word ("tax", "reform", "law") says nothing about direction.
  return 'Other';
}

function classifySeverity(h: string, stageHint?: string): PolicySeverity {
  const s = `${h} ${(stageHint || '').toLowerCase()}`;
  if (has(s, ['enacted', 'passed', 'comes into force', 'takes effect', 'effective', 'signed into law', 'royal assent', 'approved', 'in force']))
    return 'Enacted';
  if (has(s, ['committee', 'reading', 'debate', 'consultation', 'draft bill', 'tabled', 'parliament', 'vote on', 'bill ']))
    return 'Committee';
  if (has(s, ['propos', 'plan', 'considering', 'mull', 'weigh', 'review', 'draft']))
    return 'Proposed';
  return 'Unclear';
}

function classifySegment(h: string): string {
  if (has(h, ['non-dom', 'non domiciled', 'resident non-dom'])) return 'Non-domiciled residents';
  if (has(h, ['capital gains', ' cgt'])) return 'Capital gains';
  if (has(h, ['inheritance', 'estate tax', 'death tax'])) return 'Inheritance / estates';
  if (has(h, ['wealth tax', 'net worth', 'billionaire'])) return 'UHNWI wealth';
  if (has(h, ['corporate', 'company', 'business', 'spv', 'holding'])) return 'Corporate structures';
  if (has(h, ['family office', 'trust ', 'foundation'])) return 'Family offices / trusts';
  return '';
}

/**
 * Internal weight (0-100) for the Policy Risk sub-score only — how far along
 * and how firm a policy reads. Not a probability and never published.
 */
function stageWeight(type: PolicyType, severity: PolicySeverity, h: string): number {
  let p = severity === 'Enacted' ? 100 : severity === 'Committee' ? 55 : 30;
  if (has(h, ['majority', 'backed', 'supported', 'agreed', 'set to', 'will introduce', 'confirmed'])) p += 15;
  if (has(h, ['opposition', 'blocked', 'delayed', 'scrapped', 'u-turn', 'abandon', 'unlikely', 'rejected', 'watered down'])) p -= 25;
  if (type === 'Other') p -= 10;
  return Math.max(5, Math.min(100, p));
}

/** Signed Policy-Risk contribution: adverse policy pushes flight risk up. */
function riskDelta(type: PolicyType, severity: PolicySeverity, weight: number): number {
  const base =
    type === 'Capital Control'
      ? 26
      : type === 'Tax Increase'
        ? 22
        : type === 'Regulatory Tightening'
          ? 12
          : type === 'Tax Relief'
            ? -16
            : 4;
  const sevMul = severity === 'Enacted' ? 1 : severity === 'Committee' ? 0.7 : 0.45;
  return Math.round(base * sevMul * (0.5 + weight / 200));
}

function toEvent(
  country: string,
  title: string,
  source: string,
  publishedMs: number,
  url?: string,
  stageHint?: string,
): PolicyEvent {
  const h = ` ${title.toLowerCase()} `;
  const policyType = classifyType(h);
  const severity = classifySeverity(h, stageHint);
  const segment = classifySegment(h);
  const weight = stageWeight(policyType, severity, h);
  const d = new Date(publishedMs);
  return {
    country,
    date: `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`,
    publishedMs,
    source,
    title,
    url,
    policyType,
    severity,
    segment,
    passageProb: null,
    riskDelta: riskDelta(policyType, severity, weight),
  };
}

// ---- UK Parliament Bills API (official, keyless) ------------------------
interface UkBillItem {
  shortTitle?: string;
  currentStage?: { description?: string };
  lastUpdate?: string;
  billId?: number;
}

async function fetchUkBills(country: string): Promise<PolicyEvent[]> {
  const url =
    'https://bills-api.parliament.uk/api/v1/Bills?SearchTerm=' +
    encodeURIComponent('tax') +
    '&SortOrder=DateUpdatedDescending&Take=15';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
    if (!res.ok) return [];
    const json = (await res.json()) as { items?: UkBillItem[] };
    const items = json.items ?? [];
    return items
      .filter((b) => {
        const t = (b.shortTitle || '').toLowerCase();
        return /tax|wealth|finance|non-dom|capital|inheritance|levy/.test(t);
      })
      .slice(0, 8)
      .map((b) =>
        toEvent(
          country,
          b.shortTitle || 'Untitled bill',
          'UK Parliament',
          b.lastUpdate ? parseUtc(b.lastUpdate) || Date.now() : Date.now(),
          b.billId ? `https://bills.parliament.uk/bills/${b.billId}` : undefined,
          b.currentStage?.description,
        ),
      );
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

// Policy-focused news query overlaid on the country term.
const POLICY_TERMS =
  '(tax OR "wealth tax" OR "non-dom" OR "capital gains" OR inheritance OR regulation OR levy OR "capital control" OR reform OR "family office" OR relocation)';

// A genuine fiscal / regulatory / wealth-movement signal must be present for a
// news headline to count as a policy event — filters out political-personality
// noise (e.g. party names like "Reform UK") that the broad query pulls in.
const POLICY_SIGNAL = [
  'tax',
  'levy',
  'duty',
  'tariff',
  'wealth',
  'capital gain',
  'inheritance',
  'estate',
  'non-dom',
  'fiscal',
  'budget',
  'regulat',
  'compliance',
  'licens',
  'sanction',
  'capital control',
  'relocat',
  'emigrat',
  'golden visa',
  'family office',
  'offshore',
  'exit tax',
  'reform package',
];
const isPolicyRelevant = (title: string) => {
  const h = ` ${title.toLowerCase()} `;
  return POLICY_SIGNAL.some((t) => h.includes(t));
};

/** Collect + classify recent policy events for a country. */
export async function fetchPolicyEvents(country: CountryConfig): Promise<PolicyEvent[]> {
  const out: PolicyEvent[] = [];
  try {
    const news = await fetchNews(`${country.term} ${POLICY_TERMS}`, 10);
    for (const a of news.filter((n) => isPolicyRelevant(n.title)).slice(0, 8)) {
      out.push(toEvent(country.name, a.title, a.source, a.publishedMs, a.url || undefined));
    }
  } catch {
    /* ignore */
  }
  if (country.hansard) {
    const bills = await fetchUkBills(country.name);
    out.push(...bills);
  }
  // Newest first, de-dupe by title.
  const seen = new Set<string>();
  return out
    .filter((e) => {
      const k = e.title.toLowerCase().slice(0, 60);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .sort((a, b) => b.publishedMs - a.publishedMs)
    .slice(0, 10);
}
