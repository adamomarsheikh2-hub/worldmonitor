// Client for GET /api/world/changes — the "What changed today" digest.
import type { LiveChannel, ThreatLevel } from './world';

export interface ChangeSource {
  title: string;
  url: string | null;
  source: string;
  publishedMs: number;
  /** When the app first stored the story; null when unknown. */
  retrievedMs: number | null;
}

export interface ChangeMover {
  id: string;
  iso3: string;
  name: string;
  from: number;
  to: number;
  delta: number;
  levelFrom: ThreatLevel;
  levelTo: ThreatLevel;
  driver: { key: LiveChannel; delta: number } | null;
  sources: ChangeSource[];
}

export interface ChangeFloor {
  id: string;
  iso3: string;
  name: string;
  floor: number;
  score: number;
  sources: ChangeSource[];
}

export interface ChangeEvent {
  id: string;
  channel: 'conflict' | 'hazard' | 'unrest' | 'deescalation';
  kind: string;
  iso3s: string[];
  deaths: number | null;
  severity: number;
  title: string;
  sources: ChangeSource[];
}

export interface ChangesSummary {
  text: string;
  cites: string[];
  generatedAt: number;
  lang: string;
  model: string | null;
}

export interface ChangesDigest {
  now: number;
  baseline: { ts: number; partial: boolean; seeded: boolean } | null;
  firstSnapAt: number | null;
  tension: { now: number; then: number | null; labelNow: string; labelThen: string | null } | null;
  newlyHigh: ChangeMover[];
  bandUp: ChangeMover[];
  bandDown: ChangeMover[];
  movers: ChangeMover[];
  newFloors: ChangeFloor[];
  events: ChangeEvent[];
  deesc: ChangeEvent[];
  methodVersion: string;
  ai: { enabled: boolean; summary: ChangesSummary | null; generating: boolean };
}

export async function getChanges(lang: string): Promise<ChangesDigest> {
  const res = await fetch(`/api/world/changes?lang=${lang === 'de' ? 'de' : 'en'}`);
  if (!res.ok) throw new Error(`changes ${res.status}`);
  return res.json();
}
