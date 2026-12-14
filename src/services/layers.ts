// Client for live map layers + cyber.
export type LayerKey = 'aircraft' | 'flights' | 'ships' | 'chokepoints' | 'cyber';

// Heading/course/speed are null when the source doesn't report them.
export type AircraftRow = [string, number, number, number | null, number | null, number | null, string, string, string];
export type FlightRow = [number, number, number | null, number | null, string, string];
export type ShipKind = 'cargo' | 'tanker' | 'passenger' | 'military' | 'fishing' | 'other';
export type ShipRow = [number, number, number, number | null, number | null, string, ShipKind, string];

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
  flights: { items: FlightRow[]; updatedAt: number | null; error?: string | null };
  ships: { items: ShipRow[]; updatedAt: number | null; global?: boolean };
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
  const res = await fetch(`/api/cyber/country/${encodeURIComponent(iso3)}`);
  if (!res.ok) throw new Error(`cyber ${res.status}`);
  return res.json();
}

export const LAYER_COLORS: Record<LayerKey, string> = {
  aircraft: '#f0b429',
  flights: '#7fb7ff',
  ships: '#4fc3a1',
  chokepoints: '#ff7a59',
  cyber: '#b07cff',
};

export const SHIP_COLORS: Record<ShipKind, string> = {
  cargo: '#4fc3a1',
  tanker: '#e08a4a',
  passenger: '#7aa7e0',
  military: '#e05d5d',
  fishing: '#b5c27a',
  other: '#9aa3b2',
};
