// Client for GET /api/world/breaking — the "Breaking" strip under the top bar.
// Every item is an ingested headline with its own publisher, link and time;
// the server picks and de-duplicates them (server/src/world/breaking.ts).

export type BreakingLevel = 'critical' | 'high' | 'medium' | 'info' | 'deesc';

export interface BreakingSource {
  title: string;
  url: string | null;
  source: string;
  publishedMs: number;
}

export interface BreakingItem {
  id: string;
  /** 'breaking' = first reported in the last 12 h and corroborated; 'recent' = filler from the last 24 h. */
  tier: 'breaking' | 'recent';
  level: BreakingLevel;
  channel: 'conflict' | 'unrest' | 'hazard' | 'deescalation' | 'info';
  severity: number;
  deaths: number | null;
  iso3s: string[];
  title: string;
  url: string | null;
  source: string;
  publishedMs: number;
  firstMs: number;
  latestMs: number;
  outlets: number;
  more: BreakingSource[];
}

export interface BreakingResponse {
  items: BreakingItem[];
  generatedAt: number;
  windowHours: number;
}

export const BREAKING_COLORS: Record<BreakingLevel, string> = {
  critical: '#ff2d55',
  high: '#ff5a3c',
  medium: '#f2a33c',
  info: '#7aa2d6',
  deesc: '#3fbf7f',
};

export async function getBreaking(): Promise<BreakingResponse> {
  const res = await fetch('/api/world/breaking');
  if (!res.ok) throw new Error(`breaking ${res.status}`);
  return (await res.json()) as BreakingResponse;
}
