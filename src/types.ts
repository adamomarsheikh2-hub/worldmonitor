// Shared domain models for Asteria Sentinel.
// Field names mirror the design-handoff data modules 1:1 so view logic maps directly.

export type TierKey = 'green' | 'yellow' | 'red';
export type ThemeName = 'warm' | 'navy';
export type Level = 'High' | 'Medium' | 'Low';
export type SectorStatus = 'Strong' | 'Developing' | 'Weak';

export interface ScoreTier {
  label: string;
  tint: string;
  soft: string;
  text: string;
}

export type ScoreTiers = Record<TierKey, ScoreTier>;

/** Broad globe tint map — country name -> tier. Only the profiled countries carry full dossiers. */
export type GlobeScores = Record<string, TierKey>;

export interface OppEntry {
  name: string;
  detail: string;
}

export type OppCategory =
  | 'Companies'
  | 'Family Offices'
  | 'Asset Managers'
  | 'Hedge Funds'
  | 'Private Equity Firms'
  | 'Venture Capital Firms'
  | 'Digital Asset Companies'
  | 'AI Companies'
  | 'FinTech Companies'
  | 'High-Growth Companies';

export type Opportunities = Record<OppCategory, OppEntry[]>;

export interface Signal {
  date: string;
  type: string;
  title: string;
  detail: string;
}

export interface IntelItem {
  date: string;
  category: string;
  title: string;
  detail: string;
}

export interface Stat {
  k: string;
  v: string;
}

export interface Snapshot {
  stats: Stat[];
  chartLabel: string;
  chart: number[];
}

export interface RelationEntry {
  name: string;
  detail: string;
}

export interface Relationships {
  status: string;
  relationships: RelationEntry[];
  visits: RelationEntry[];
  meetings: RelationEntry[];
  mous: RelationEntry[];
  recommended: RelationEntry[];
}

export interface Country {
  code: string;
  region: string;
  score: TierKey;
  value: number;
  tagline: string;
  opportunities: Opportunities;
  signals: Signal[];
  intelligence: IntelItem[];
  snapshot: Snapshot;
  relationships: Relationships;
}

export type Countries = Record<string, Country>;

export interface UaeFilter {
  key: string;
  label: string;
  short: string;
}

export type ActionName =
  | 'Invest'
  | 'Partner'
  | 'Contact'
  | 'Monitor'
  | 'Urgent Review'
  | 'Avoid';

export type ActionTone = Record<string, TierKey>;

export interface SectorNote {
  k: string;
  v: SectorStatus;
  note: string;
}

export interface Agreement {
  date: string;
  text: string;
}

export interface Brief {
  situation: string;
  relevance: string;
  trade: string;
  investment: string;
  risk: Level;
  deal: Level;
  action: string;
  relevanceLevel: string;
  sectors: SectorNote[];
  agreements: Agreement[];
  tags: string[];
}

export type Briefs = Record<string, Brief>;

export interface NewsItem {
  id: string;
  country: string;
  score: number;
  category: string;
  type: string;
  date: string;
  time: string;
  source: string;
  /** Link to the source article (present for ingested/live items). */
  url?: string;
  headline: string;
  summary: string;
  detail: string;
  relevance: Level;
  deal: Level;
  riskLevel: Level;
  marketImpact: Level;
  why: string;
  opportunity: string;
  risk: string;
  action: string;
  actionLine: string;
  sectors: string[];
  related: string[];
  tags: string[];
  // ---- provenance (set by the server's source adapters) ----
  provider?: string;
  publishedMs?: number;
  retrievedMs?: number;
  feedSummary?: string;
  /** Present when the summary / analysis fields were written by the LLM. */
  ai?: { model: string | null; generatedMs: number; basis: 'article' | 'feed-summary' };
}
