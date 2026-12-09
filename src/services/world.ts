// Client for the neutral world-monitor API (/api/world, /api/country/:iso3).

export type ThreatLevel = 'Stable' | 'Guarded' | 'Elevated' | 'High' | 'Severe';
export type ThreatCategory = 'conflict' | 'terror' | 'unrest' | 'crisis' | 'escalation';

export interface IndexEntry {
  iso3: string;
  name: string;
  nameDe: string;
  flag: string;
  region: string;
  subregion: string;
}

export interface TensionDriver {
  iso3: string;
  name: string;
  score: number;
  weight: number;
}

export interface WorldTension {
  score: number;
  level: 1 | 2 | 3 | 4 | 5;
  label: string;
  components: { key: string; label: string; value: number; detail: string; drivers: TensionDriver[] }[];
  hotspots: number;
  coverage: { swept: number; total: number };
  updatedAt: number | null;
}

export interface WorldResponse {
  index: IndexEntry[];
  /** ISO numeric id (or atlas name) → ISO3 */
  atlas: Record<string, string>;
  threat: Record<string, { score: number; level: ThreatLevel }>;
  tension: WorldTension;
}

export interface Headline {
  title: string;
  source: string;
  url: string;
  publishedMs: number;
  categories: ThreatCategory[];
}

export interface Threat {
  score: number;
  level: ThreatLevel;
  split: Record<ThreatCategory, number>;
  flagged: number;
  total: number;
}

export interface Leader {
  name: string;
  office: string;
  photo: string | null;
  wikidata: string;
}

export interface Chamber {
  name: string;
  seats: number | null;
  parties: { name: string; seats: number; color: string }[];
  wikidata: string;
}

export interface CountryProfile {
  meta: {
    iso3: string;
    iso2: string;
    name: string;
    nameDe: string;
    official: string;
    flag: string;
    capital: string;
    region: string;
    subregion: string;
    area: number;
    languages: string[];
    currencies: { code: string; name: string; symbol: string }[];
    borders: string[];
    unMember: boolean;
    landlocked: boolean;
  };
  government: {
    system: string[];
    headOfState: Leader | null;
    headOfGovernment: Leader | null;
    capital: { name: string; lat: number; lon: number } | null;
    legislature: { name: string; chambers: Chamber[] } | null;
    wikidata: string;
  } | null;
  indicators: Partial<
    Record<
      'population' | 'gdp' | 'gdpGrowth' | 'gdpPerCapita' | 'inflation' | 'unemployment' | 'debt' | 'military',
      { value: number; year: string }
    >
  > | null;
  weather: {
    tempC: number;
    code: number;
    windKmh: number;
    windDir: number;
    humidity: number;
    precipMm: number;
    cloud: number;
    timezone: string;
    utcOffsetSec: number;
    daily: { date: string; code: number; max: number; min: number }[];
  } | null;
  weatherAt: string;
  fx: { code: string; name: string; symbol: string; perUsd: number; usd: number; updatedAt: number } | null;
  threat: Threat | null;
  headlines: Headline[];
  pulseAt: number | null;
}

export async function getWorld(): Promise<WorldResponse> {
  const res = await fetch('/api/world');
  if (!res.ok) throw new Error(`world ${res.status}`);
  return res.json();
}

export async function getCountry(iso3: string): Promise<CountryProfile> {
  const res = await fetch(`/api/country/${encodeURIComponent(iso3)}`);
  if (!res.ok) throw new Error(`country ${res.status}`);
  return res.json();
}

export async function getCountryGov(
  iso3: string,
): Promise<Pick<CountryProfile, 'government' | 'weather' | 'weatherAt'>> {
  const res = await fetch(`/api/country/${encodeURIComponent(iso3)}/gov`);
  if (!res.ok) throw new Error(`country gov ${res.status}`);
  return res.json();
}

export async function getHotspots(): Promise<{ items: (Headline & { iso3: string })[] }> {
  const res = await fetch('/api/world/hotspots');
  if (!res.ok) throw new Error(`hotspots ${res.status}`);
  return res.json();
}

// ---- shared presentation helpers ----------------------------------------
export const THREAT_COLORS: Record<ThreatLevel, string> = {
  Stable: '#5f9a78',
  Guarded: '#9fae62',
  Elevated: '#d2b155',
  High: '#d68a4e',
  Severe: '#c4544a',
};

export const TENSION_COLORS = ['#5f9a78', '#9fae62', '#d2b155', '#d68a4e', '#c4544a'];

export const CATEGORY_LABELS: Record<ThreatCategory, string> = {
  conflict: 'Armed conflict',
  terror: 'Terrorism',
  unrest: 'Civil unrest',
  crisis: 'Humanitarian',
  escalation: 'Escalation',
};

export function ago(ms: number): string {
  const m = Math.max(0, Math.round((Date.now() - ms) / 60000));
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.round(h / 24)}d ago`;
}
