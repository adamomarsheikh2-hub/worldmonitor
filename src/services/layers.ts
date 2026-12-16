// Client for live map layers + cyber.
// (The commercial 'flights' layer was dropped on 2026-12-15; military aircraft only.)
export type LayerKey = 'aircraft' | 'ships' | 'chokepoints' | 'cyber';

// Heading/course/speed are null when the source doesn't report them.
export type AircraftRow = [string, number, number, number | null, number | null, number | null, string, string, string];
export type ShipKind = 'cargo' | 'tanker' | 'passenger' | 'military' | 'lawenf' | 'fishing' | 'other';
// mmsi, lat, lon, course, speed (kn), name, kind, destination, true heading, flag ISO3 ('' unknown).
export type ShipRow = [number, number, number, number | null, number | null, string, ShipKind, string, number | null, string];

/** A conflict / war-risk sea zone where every vessel is shown (server/src/layers/zones.ts). */
export interface ShipZone {
  id: string;
  name: string;
  nameDe: string;
  risk: number | null;
  always: boolean;
  active: boolean;
  ships: number;
}

export interface ChokepointItem {
  id: string;
  name: string;
  nameDe: string;
  lat: number;
  lon: number;
  countries: string[];
  note: string;
  noteDe: string;
  risk: number | null;
  ships: number;
}

export interface CyberPoint {
  iso3: string;
  lat: number;
  lon: number;
  count: number;
  last7: number;
}

export interface LayerData {
  aircraft: { items: AircraftRow[]; updatedAt: number | null };
  ships: {
    items: ShipRow[];
    updatedAt: number | null;
    global?: boolean;
    zones?: ShipZone[];
    counts?: { tracked: number; shown: number; military: number; lawenf: number; inPort?: number };
  };
  chokepoints: { items: ChokepointItem[] };
  cyber: { items: CyberPoint[]; updatedAt: number | null };
}

export async function getLayer<K extends LayerKey>(key: K): Promise<LayerData[K]> {
  const res = await fetch(`/api/layers/${key}`);
  if (!res.ok) throw new Error(`layer ${key} ${res.status}`);
  return res.json();
}

export interface KevItem {
  cve: string;
  vendor: string;
  product: string;
  name: string;
  added: string;
  ransomware: boolean;
  description: string;
}
export interface Victim {
  name: string;
  group: string;
  sector: string;
  iso3: string | null;
  discoveredMs: number;
  website: string;
}
export interface CyberOverview {
  kev: KevItem[];
  victims: Victim[];
  victimsTotal: number;
  topGroups: { name: string; count: number }[];
  victimsAt: number | null;
}
export interface CyberCountry {
  victims: Victim[];
  victimsTotal: number;
  news: { title: string; source: string; url: string; publishedMs: number }[];
  victimsAt: number | null;
}

export const getCyber = async (): Promise<CyberOverview> => (await fetch('/api/cyber')).json();
export async function getCyberCountry(iso3: string): Promise<CyberCountry> {
  const res = await fetch(`/api/cyber/country/${encodeURIComponent(iso3)}`, { signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`cyber ${res.status}`);
  return res.json();
}

export const LAYER_COLORS: Record<LayerKey, string> = {
  aircraft: '#f0b429',
  ships: '#4fc3a1',
  chokepoints: '#ff7a59',
  cyber: '#b07cff',
};

// Military stands out; coast guard, tanker and cargo each have a colour;
// passenger, fishing and unknown share the neutral "other" grey.
export const SHIP_COLORS: Record<ShipKind, string> = {
  military: '#ff5a5f',
  lawenf: '#5aa9ff',
  tanker: '#f0a04b',
  cargo: '#4fc3a1',
  passenger: '#b8c0cc',
  fishing: '#b8c0cc',
  other: '#b8c0cc',
};

/** Legend rows for the ships layer, in drawing-priority order. */
export const SHIP_LEGEND: ShipKind[] = ['military', 'lawenf', 'tanker', 'cargo', 'other'];
