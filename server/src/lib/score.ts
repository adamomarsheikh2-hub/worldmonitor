// Rule-based neutral news scorer: turns a raw headline into a scored NewsItem
// (tags, sectors, levels, action, score, tier). Keyword/heuristic driven —
// no LLM. The long-form prose fields (detail / why / opportunity / risk /
// actionLine) are left empty: only the LLM pass (providers/analysis.ts) fills
// them, from retrieved text. Hard news (conflict, terror, disasters, accidents,
// unrest — world/threat.ts classify) is never classed as a business signal.
import type { Level, NewsItem, RawArticle } from '../types';
import { classify, type ThreatCategory } from '../world/threat';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Keyword lists match at a word start ("port" must not match "report" or
// "support"); a trailing "|" marks a whole word ("ai|" must not match "aid").
type Kw = RegExp;
const kw = (list: string[]): Kw =>
  new RegExp(
    `(?<![\\p{L}\\p{N}])(?:${list
      .map((w) => (w.endsWith('|') ? `${esc(w.slice(0, -1))}(?![\\p{L}])` : esc(w)))
      .join('|')})`,
    'iu',
  );
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Signal-lens filter tags -> trigger keywords. 'gain' and 'high' are not
// keyword tags: see scoreArticle.
const TAG_KEYWORDS: Record<string, Kw> = {
  deal: kw(['acquisition', 'acquires', 'acquire|', 'acquired', 'merger', 'm&a|', 'buyout', 'takeover', 'stake|', 'stakes|', 'divest', 'deal|', 'deals|']),
  invest: kw([
    'invest|', 'invests|', 'invested|', 'investing|', 'investment', 'investor', 'funding round', 'raises $', 'raised $', 'capital raise', 'venture capital', 'private equity', 'ipo|', 'ipos|',
    'listing', 'sovereign wealth', 'venture fund', 'investment fund', 'wealth fund', 'fund launch', 'launches fund', 'valuation', 'series a|', 'series b|', 'series c|',
  ]),
  trade: kw(['trade deal', 'trade agreement', 'trade pact', 'trade talks', 'trade war', 'export', 'import', 'tariff', 'trade corridor',
    'supply chain', 'logistics', 'port|', 'ports|', 'shipping', 'cepa|', 'free trade', 'trade surplus', 'trade deficit', 'bilateral trade']),
  partner: kw(['partnership', 'partners with', 'partner with', 'joint venture', 'mou|', 'memorandum of understanding', 'cooperation agreement',
    'collaborat', 'alliance', 'teams up']),
  risk: kw(['risk', 'sanction', 'default', 'crisis', 'tension', 'dispute', 'volatil', 'warning', 'warns', 'probe', 'lawsuit', 'fraud',
    'ban|', 'bans|', 'banned', 'slump', 'plunge', 'downgrade', 'recession', 'inflation', 'shortage']),
  diplo: kw(['diplomat', 'summit', 'foreign minister', 'bilateral', 'accord', 'talks|', 'state visit', 'official visit', 'delegation',
    'envoy', 'ambassador', 'embassy']),
  strategic: kw(['strategic', 'artificial intelligence', 'ai|', 'semiconductor', 'chip|', 'chips|', 'chipmaker', 'critical minerals',
    'rare earth', 'infrastructure', 'data center', 'data centre', 'energy security', 'food security']),
};

// Sectors (ordered by display priority) -> keywords. No default: an item that
// matches nothing has no sector.
const SECTOR_KEYWORDS: [string, Kw][] = [
  ['AI', kw(['artificial intelligence', 'ai|', 'compute|', 'chip|', 'chips|', 'chipmaker', 'semiconductor', 'data center', 'data centre', 'openai', 'nvidia', 'g42|', 'humain'])],
  ['Energy', kw(['energy', 'oil|', 'crude', 'gas|', 'lng|', 'renewable', 'solar', 'hydrogen', 'nuclear power', 'nuclear plant', 'adnoc', 'aramco', 'acwa', 'power grid', 'electricity', 'opec'])],
  ['Finance', kw(['bank|', 'banks|', 'banking', 'central bank', 'investment fund', 'hedge fund', 'wealth fund', 'investment', 'investor', 'capital markets', 'venture capital', 'ipo|', 'fintech', 'wealth', 'private equity', 'family office', 'stock', 'shares|', 'bond|', 'bonds|', 'credit', 'asset management', 'asset manager', 'difc', 'adgm', 'insurer', 'lender'])],
  ['Logistics', kw(['logistics', 'port|', 'ports|', 'shipping', 'supply chain', 'freight', 'dp world', 'cargo', 'trade corridor', 'container'])],
  ['Real Estate', kw(['real estate', 'property', 'properties', 'realty', 'housing', 'property developer', 'reit|', 'reits|'])],
  ['Defense', kw(['defense contract', 'defence contract', 'defense industry', 'defence industry', 'arms deal', 'arms sale', 'weapons order', 'edge group', 'procure', 'missile system', 'air defense system', 'air defence system', 'fighter jets'])],
  ['Tourism', kw(['tourism', 'tourist', 'hotel', 'hospitality', 'airline', 'aviation'])],
  ['Trade', kw(['trade deal', 'trade agreement', 'export', 'import', 'tariff', 'cepa|', 'free trade'])],
  ['Food Security', kw(['food security', 'agri', 'agriculture', 'farmland', 'wheat', 'grain'])],
];

// Aliases used to detect other profiled countries mentioned in a headline.
// (No bare "Washington": it is as often the US state or a sports team.)
const COUNTRY_ALIASES: [string, Kw][] = [
  ['United Arab Emirates', kw(['uae|', 'united arab emirates', 'abu dhabi', 'dubai', 'emirati'])],
  ['Saudi Arabia', kw(['saudi', 'riyadh', 'pif|', 'neom|', 'aramco'])],
  ['Singapore', kw(['singapore', 'temasek'])],
  ['United States of America', /(?<![\p{L}])(?:united states|white house|pentagon)|(?<![\p{L}.])(?:U\.S\.|US|USA)(?![\p{L}])/u],
  ['Switzerland', kw(['switzerland', 'swiss', 'geneva', 'zurich'])],
  ['United Kingdom', /(?<![\p{L}])(?:united kingdom|britain|british|london|downing street)|(?<![\p{L}.])UK(?![\p{L}])/iu],
  ['India', kw(['india|', 'indian', 'mumbai', 'delhi', 'bengaluru'])],
];

function pad(text: string): string {
  return ` ${text} `;
}
function matchAny(hay: string, re: Kw): boolean {
  return re.test(hay);
}

// Concrete magnitude words / figures in a headline.
const MAGNITUDE = kw(['billion', 'trillion', 'record|', 'largest', 'biggest', 'landmark', 'major|']);
const COUNT = /(?<![\p{L}\p{N}])\d[\d,]*\s+(?:people|dead|killed|injured|wounded|soldiers|civilians|workers|migrants|jobs)|(?:kills?|killed|death toll[^\d]{0,12})\s+(?:at least\s+)?\d/iu;
const FIGURE = /(?:[$€£¥]\s?\d|\d+(?:[.,]\d+)?\s?(?:%|percent|bn|billion|million|mn|trillion|tonnes|barrels))/i;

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

// Hard news: conflict, terror, disasters/accidents, unrest. Escalation
// (sanctions, threats) is left to the business rules.
const HARD: ThreatCategory[] = ['conflict', 'terror', 'crisis', 'unrest'];
function hardNews(title: string): ThreatCategory[] | null {
  const cats = classify(title).filter((c) => HARD.includes(c));
  return cats.length ? cats : null;
}
function hardNewsType(cats: ThreatCategory[]): string {
  if (cats.includes('terror')) return 'Terrorism';
  if (cats.includes('conflict')) return 'Conflict';
  if (cats.includes('unrest')) return 'Unrest';
  return 'Crisis';
}

function tierScoreFor(article: RawArticle, hay: string, activeTags: string[]): number {
  let s = 54;
  if (activeTags.includes('deal')) s += 6;
  if (activeTags.includes('invest')) s += 8;
  if (activeTags.includes('strategic')) s += 8;
  if (activeTags.includes('partner')) s += 5;
  if (activeTags.includes('trade')) s += 5;
  if (activeTags.includes('diplo')) s += 3;
  if (matchAny(hay, MAGNITUDE)) s += 8;
  const ageH = (Date.now() - article.publishedMs) / 3600000;
  if (ageH < 24) s += 6;
  else if (ageH < 48) s += 3;
  return Math.max(40, Math.min(97, Math.round(s)));
}

function pickType(hay: string): string {
  if (matchAny(hay, kw(['acquisition', 'acquires', 'merger', 'buyout', 'takeover']))) return 'M&A';
  if (matchAny(hay, kw(['ipo|', 'listing', 'flotation']))) return 'IPO';
  if (matchAny(hay, kw(['raises $', 'raised $', 'funding round', 'valuation']))) return 'Funding';
  if (matchAny(hay, kw(['mou|', 'partnership', 'joint venture', 'cooperation agreement']))) return 'Partnership';
  if (matchAny(hay, kw(['headquarters', 'regional hq', 'rhq|']))) return 'Regional HQ';
  if (matchAny(hay, kw(['family office']))) return 'Family Office';
  if (matchAny(hay, kw(['regulation', 'regulator', 'framework', 'law|', 'laws|', 'tax|', 'taxes|', 'policy', 'licence', 'license']))) return 'Policy';
  if (matchAny(hay, kw(['trade deal', 'trade agreement', 'export', 'trade corridor', 'tariff']))) return 'Trade';
  if (matchAny(hay, TAG_KEYWORDS.invest) || matchAny(hay, TAG_KEYWORDS.deal)) return 'Investment';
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
  const hard = hardNews(article.title);

  let activeTags = Object.keys(TAG_KEYWORDS).filter((t) => matchAny(hay, TAG_KEYWORDS[t]));
  let sectors = SECTOR_KEYWORDS.filter(([, re]) => matchAny(hay, re)).map(([s]) => s);
  if (hard) {
    // A drone strike on a capital city is not an investment signal.
    activeTags = activeTags.filter((t) => t === 'risk' || t === 'diplo');
    if (!activeTags.includes('risk')) activeTags.push('risk');
    sectors = [];
  }

  const score = tierScoreFor(article, hay, activeTags);
  const type = hard ? hardNewsType(hard) : pickType(hay);

  const riskLevel: Level = hard
    ? hard.includes('conflict') || hard.includes('terror')
      ? 'High'
      : 'Medium'
    : activeTags.includes('risk')
      ? 'Medium'
      : 'Low';
  const dealLevel = levelFrom(
    (activeTags.includes('deal') ? 1 : 0) + (activeTags.includes('invest') ? 1 : 0),
    2,
    1,
  );
  const relevance = levelFrom(activeTags.length, 4, 2);
  // Market impact needs a market-facing signal, not just a big word.
  const marketFacing = !hard && ['deal', 'invest', 'trade', 'strategic'].some((t) => activeTags.includes(t));
  const marketImpact: Level = marketFacing
    ? matchAny(hay, MAGNITUDE) || FIGURE.test(article.title)
      ? 'High'
      : score >= 80
        ? 'Medium'
        : 'Low'
    : 'Low';

  const action = pickAction(activeTags, riskLevel);

  // Other profiled countries mentioned in the headline.
  const related = COUNTRY_ALIASES.filter(([name, re]) => name !== countryName && re.test(hay)).map(([name]) => name);

  const tags = [...activeTags];
  // "Information Gain": the item states a concrete, checkable figure (an
  // amount, a percentage, a volume, a casualty count) in its headline or its
  // retrieved summary — not just a headline about something happening.
  if (FIGURE.test(article.title) || COUNT.test(article.title) || FIGURE.test(article.summary ?? '')) tags.push('gain');
  if (score >= 85) tags.push('high');

  const topSector = sectors[0];
  const category = !topSector ? (type === 'Update' ? 'General' : type) : topSector === type ? type : `${topSector} / ${type}`;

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
    // Long-form fields stay empty unless the LLM pass writes them from
    // retrieved text; no templated prose.
    detail: '',
    relevance,
    deal: dealLevel,
    riskLevel,
    marketImpact,
    why: '',
    opportunity: '',
    risk: '',
    action,
    actionLine: '',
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
  return hardNews(title) ? hardNewsType(classify(title)) : pickType(pad(title));
}

/** First matching sector, or '' when nothing matches (no default sector). */
export function topSector(title: string): string {
  if (hardNews(title)) return '';
  const hay = pad(title);
  const found = SECTOR_KEYWORDS.find(([, kw]) => matchAny(hay, kw));
  return found ? found[0] : '';
}

export function monthYear(ms: number): string {
  const d = new Date(ms);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}
