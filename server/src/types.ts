// Server-side domain types. NewsItem mirrors the frontend `src/types.ts`
// NewsItem 1:1 (plus an optional source `url`) so the API plugs straight in.
export type Level = 'High' | 'Medium' | 'Low';

export interface NewsItem {
  id: string;
  country: string;
  score: number;
  category: string;
  type: string;
  date: string;
  time: string;
  source: string;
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
  // ---- provenance ----
  /** Adapter that retrieved the item, e.g. "rss:bbc-world" or "google-news-rss". */
  provider?: string;
  publishedMs?: number;
  retrievedMs?: number;
  /** Feed-provided summary text as retrieved (not generated). */
  feedSummary?: string;
  /** Present when summary/analysis fields were written by the LLM. */
  ai?: { model: string | null; generatedMs: number; basis: 'article' | 'feed-summary' };
}

/** Economic stat overrides keyed by the frontend stat label (e.g. "GDP"). */
export type EconStats = Record<string, string>;

export interface RawArticle {
  title: string;
  source: string;
  url: string;
  publishedMs: number;
  /** When we fetched it. */
  retrievedMs?: number;
  /** Adapter that retrieved it. */
  provider?: string;
  /** Feed-provided summary, if the source has one. */
  summary?: string;
}

// Per-country dossier feeds derived from real news (mirror the frontend types).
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

export interface Agreement {
  date: string;
  text: string;
}

export interface CountryData {
  signals: Signal[];
  intelligence: IntelItem[];
  agreements: Agreement[];
}
