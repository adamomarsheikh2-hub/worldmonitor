// Rule-based neutral news scorer: turns a raw headline into a scored NewsItem
// (tags, sectors, levels, action, score, tier). Keyword/heuristic driven —
// no LLM. The long-form prose fields are templated from detected signals.
import type { Level, NewsItem, RawArticle } from '../types';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Signal-lens filter tags -> trigger keywords.
const TAG_KEYWORDS: Record<string, string[]> = {
  deal: ['acquisition', 'acquires', 'acquire', 'merger', 'm&a', 'buyout', 'takeover', 'stake', 'deal', 'divest'],
  invest: ['invest', 'investment', 'funding', 'raises', 'raise', 'capital', 'ipo', 'listing', 'fund', 'commit', 'backs', 'valuation', 'round', 'billion'],
  trade: ['trade', 'export', 'import', 'tariff', 'corridor', 'supply chain', 'logistics', 'port', 'shipping', 'cepa'],
  partner: ['partnership', 'partner', 'joint venture', 'jv', 'mou', 'agreement', 'cooperation', 'collaborat', 'alliance', 'pact'],
  risk: ['risk', 'sanction', 'conflict', 'war', 'default', 'crisis', 'tension', 'dispute', 'volatil', 'warning', 'probe', 'lawsuit', 'fraud', 'ban', 'slump', 'plunge'],
  diplo: ['diplomat', 'summit', 'minister', 'president', 'bilateral', 'accord', 'talks', 'visit', 'delegation', 'envoy'],
  strategic: ['strategic', 'sovereign', 'artificial intelligence', ' ai ', 'semiconductor', 'chip', 'infrastructure', 'energy', 'defense', 'defence', 'data center', 'data centre'],
};

// Sectors (ordered by display priority) -> keywords.
const SECTOR_KEYWORDS: [string, string[]][] = [
  ['AI', ['artificial intelligence', ' ai ', 'compute', 'chip', 'semiconductor', 'data center', 'data centre', 'openai', 'nvidia', 'g42', 'humain', 'model']],
  ['Energy', ['energy', 'oil', 'gas', 'lng', 'renewable', 'solar', 'hydrogen', 'nuclear', 'adnoc', 'aramco', 'acwa', 'grid', 'power']],
  ['Finance', ['bank', 'fund', 'investment', 'capital', 'ipo', 'fintech', 'wealth', 'private equity', 'sovereign', 'family office', 'stock', 'exchange', 'bond', 'credit', 'asset management', 'difc', 'adgm']],
  ['Logistics', ['logistics', 'port', 'shipping', 'supply chain', 'rail', 'freight', 'dp world', 'cargo', 'corridor']],
  ['Real Estate', ['real estate', 'property', 'realty', 'housing', 'developer', 'reit']],
  ['Defense', ['defense', 'defence', 'military', 'arms', 'weapon', 'missile', 'edge group']],
  ['Tourism', ['tourism', 'travel', 'hotel', 'hospitality', 'airline', 'aviation', 'tourist']],
  ['Trade', ['trade', 'export', 'import', 'tariff', 'cepa']],
  ['Food Security', ['food', 'agri', 'agriculture', 'farmland', 'wheat', 'grain']],
];

// Aliases used to detect other profiled countries mentioned in a headline.
const COUNTRY_ALIASES: [string, string[]][] = [
  ['United Arab Emirates', ['uae', 'united arab emirates', 'abu dhabi', 'dubai', 'emirates']],
  ['Saudi Arabia', ['saudi', 'riyadh', 'pif', 'neom', 'aramco']],
  ['Singapore', ['singapore', 'temasek']],
  ['United States of America', ['united states', ' u.s', ' us ', 'america', 'washington']],
  ['Switzerland', ['switzerland', 'swiss', 'geneva', 'zurich']],
  ['United Kingdom', ['united kingdom', 'britain', 'british', 'london', ' uk ']],
  ['India', ['india', 'mumbai', 'delhi', 'bengaluru']],
];

function pad(text: string): string {
  return ` ${text.toLowerCase()} `;
}
function matchAny(hay: string, keywords: string[]): boolean {
  return keywords.some((k) => hay.includes(k));
}
function countMatches(hay: string, keywords: string[]): number {
  return keywords.reduce((n, k) => (hay.includes(k) ? n + 1 : n), 0);
}

function hashId(seed: string): string {
  let h = 5381;
  for (let i = 0; i < seed.length; i++) h = ((h << 5) + h + seed.charCodeAt(i)) | 0;
  return `r${(h >>> 0).toString(36)}`;
}

export function relTime(ms: number): string {
  const diff = Math.max(0, Date.now() - ms);
  const mins = Math.round(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.round(hrs / 24)}d ago`;
}

function tierScoreFor(article: RawArticle, hay: string, activeTags: string[]): number {
  let s = 54;
  if (activeTags.includes('deal')) s += 6;
  if (activeTags.includes('invest')) s += 8;
  if (activeTags.includes('strategic')) s += 8;
  if (activeTags.includes('partner')) s += 5;
  if (activeTags.includes('trade')) s += 5;
  if (activeTags.includes('diplo')) s += 3;
  if (matchAny(hay, ['billion', 'record', 'largest', 'major', 'biggest', 'landmark'])) s += 8;
  const ageH = (Date.now() - article.publishedMs) / 3600000;
  if (ageH < 24) s += 6;
  else if (ageH < 48) s += 3;
  return Math.max(40, Math.min(97, Math.round(s)));
}

function pickType(hay: string): string {
  if (matchAny(hay, ['acquisition', 'acquires', 'merger', 'buyout', 'takeover'])) return 'M&A';
  if (matchAny(hay, ['ipo', 'listing', 'flotation'])) return 'IPO';
  if (matchAny(hay, ['raises', 'funding', 'round', 'valuation'])) return 'Funding';
  if (matchAny(hay, ['mou', 'partnership', 'joint venture', 'agreement'])) return 'Partnership';
  if (matchAny(hay, ['headquarters', 'regional hq', 'rhq'])) return 'Regional HQ';
  if (matchAny(hay, ['family office'])) return 'Family Office';
  if (matchAny(hay, ['regulation', 'framework', 'law', 'tax', 'policy', 'licence', 'license'])) return 'Policy';
  if (matchAny(hay, ['trade', 'export', 'corridor', 'tariff'])) return 'Trade';
  if (matchAny(hay, ['invest', 'fund', 'capital', 'stake'])) return 'Investment';
  return 'Update';
}

function pickAction(activeTags: string[], risk: Level): string {
  if (risk === 'High') return activeTags.includes('deal') || activeTags.includes('invest') ? 'Monitor' : 'Urgent Review';
  if (activeTags.includes('invest') || activeTags.includes('deal')) return 'Invest';
  if (activeTags.includes('partner')) return 'Partner';
  if (activeTags.includes('diplo')) return 'Contact';
  return 'Monitor';
}

function levelFrom(n: number, hi: number, mid: number): Level {
  return n >= hi ? 'High' : n >= mid ? 'Medium' : 'Low';
}

/** Score a raw article into a full NewsItem with the rule-based scorer. */
export function scoreArticle(article: RawArticle, countryName: string): NewsItem {
  const hay = pad(article.title);

  const activeTags = Object.keys(TAG_KEYWORDS).filter((t) => matchAny(hay, TAG_KEYWORDS[t]));
  const sectors = SECTOR_KEYWORDS.filter(([, kw]) => matchAny(hay, kw)).map(([s]) => s);
  if (sectors.length === 0) sectors.push('Finance');

  const score = tierScoreFor(article, hay, activeTags);
  const type = pickType(hay);

  const riskLevel = levelFrom(countMatches(hay, TAG_KEYWORDS.risk), 2, 1);
  const dealLevel = levelFrom(
    (activeTags.includes('deal') ? 1 : 0) + (activeTags.includes('invest') ? 1 : 0),
    2,
    1,
  );
  const relevance = levelFrom(activeTags.length, 4, 2);
  const marketImpact = matchAny(hay, ['billion', 'record', 'largest', 'major'])
    ? 'High'
    : score >= 80
      ? 'Medium'
      : 'Low';

  const action = pickAction(activeTags, riskLevel);

  // Other profiled countries mentioned in the headline.
  const related = COUNTRY_ALIASES.filter(
    ([name, aliases]) => name !== countryName && matchAny(hay, aliases),
  ).map(([name]) => name);

  const tags = [...activeTags];
  if (!tags.includes('gain')) tags.push('gain');
  if (score >= 85) tags.push('high');

  const topSector = sectors[0];
  const category = `${topSector} / ${type}`;
  const sectorPhrase = sectors.slice(0, 2).join(' & ').toLowerCase();

  const opportunity =
    action === 'Invest'
      ? 'Potential co-investment or allocation angle for institutional capital.'
      : action === 'Partner'
        ? 'Partnership or MoU opening for strategic entities to pursue.'
        : action === 'Contact'
          ? 'Relationship or engagement opening at principal level.'
          : `Watch for ${sectorPhrase} openings relevant to the sector.`;

  const risk =
    riskLevel === 'High'
      ? 'Elevated risk — monitor for adverse impact on exposure and competitive position.'
      : riskLevel === 'Medium'
        ? 'Some execution or competitive risk to weigh before acting.'
        : 'Limited near-term risk.';

  const actionLine =
    action === 'Invest'
      ? 'Assess allocation or co-investment participation.'
      : action === 'Partner'
        ? 'Explore partnership or MoU with strategic entities.'
        : action === 'Contact'
          ? 'Initiate engagement through appropriate channels.'
          : action === 'Urgent Review'
            ? 'Review competitive/risk exposure promptly.'
            : 'Monitor for partnership or competitive impact.';

  const published = new Date(article.publishedMs);

  return {
    id: hashId(article.url || article.title),
    country: countryName,
    score,
    category,
    type,
    date: `${MONTHS[published.getUTCMonth()]} ${published.getUTCFullYear()}`,
    time: relTime(article.publishedMs),
    source: article.source,
    url: article.url || undefined,
    headline: article.title,
    summary: article.title,
    detail: `${article.source} reports: ${article.title}. Flagged for its ${sectorPhrase} significance in ${countryName}.`,
    relevance,
    deal: dealLevel,
    riskLevel,
    marketImpact,
    why: `Signals ${sectorPhrase} activity in ${countryName} with material implications for capital flows and strategic positioning in the sector.`,
    opportunity,
    risk,
    action,
    actionLine,
    sectors,
    related,
    tags,
    provider: article.provider,
    publishedMs: article.publishedMs,
    retrievedMs: article.retrievedMs,
    feedSummary: article.summary || undefined,
  };
}

// --- Small helpers reused when building the per-country dossier feeds ---

export function articleType(title: string): string {
  return pickType(pad(title));
}

export function topSector(title: string): string {
  const hay = pad(title);
  const found = SECTOR_KEYWORDS.find(([, kw]) => matchAny(hay, kw));
  return found ? found[0] : 'Finance';
}

export function monthYear(ms: number): string {
  const d = new Date(ms);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}
