// Static registry of every country (mledoze/countries via `world-countries`).
// Gives each country stable codes (ISO3 / ISO numeric used by the globe atlas),
// names (incl. German), capital, region, languages and currencies — the
// neutral backbone the all-country features hang off.
import countries from 'world-countries';

export interface CountryMeta {
  iso3: string;
  iso2: string;
  ccn3: string;
  name: string;
  nameDe: string;
  official: string;
  flag: string;
  capital: string;
  region: string;
  subregion: string;
  area: number;
  latlng: [number, number];
  languages: string[];
  currencies: { code: string; name: string; symbol: string }[];
  borders: string[];
  unMember: boolean;
  landlocked: boolean;
}

// Partially recognised / disputed entities we still want on the map + sweep.
const EXTRA_TRACKED = new Set(['TWN', 'PSE', 'UNK', 'ESH']);

export const COUNTRY_LIST: CountryMeta[] = countries
  .map((c) => ({
    iso3: c.cca3,
    iso2: c.cca2,
    ccn3: c.ccn3,
    name: c.name.common,
    nameDe: c.translations?.deu?.common ?? c.name.common,
    official: c.name.official,
    flag: c.flag,
    capital: c.capital?.[0] ?? '',
    region: c.region,
    subregion: c.subregion,
    area: c.area,
    latlng: c.latlng as [number, number],
    languages: Object.values(c.languages ?? {}),
    currencies: Object.entries(c.currencies ?? {}).map(([code, v]) => ({
      code,
      name: (v as { name: string }).name,
      symbol: (v as { symbol?: string }).symbol ?? '',
    })),
    borders: c.borders ?? [],
    unMember: c.unMember,
    landlocked: c.landlocked,
  }))
  .sort((a, b) => a.name.localeCompare(b.name));

export const BY_ISO3: Record<string, CountryMeta> = Object.fromEntries(
  COUNTRY_LIST.map((c) => [c.iso3, c]),
);

/** Countries covered by the background news/threat sweep. */
export const TRACKED: CountryMeta[] = COUNTRY_LIST.filter(
  (c) => c.unMember || EXTRA_TRACKED.has(c.iso3),
);

// Atlas features without an ISO numeric id are matched by name.
const ATLAS_NAME_TO_ISO3: Record<string, string> = {
  Kosovo: 'UNK',
  'N. Cyprus': 'CYP',
  Somaliland: 'SOM',
};

/** Index the client uses to map globe features (ISO numeric or name) → ISO3. */
export function atlasIndex(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const c of COUNTRY_LIST) if (c.ccn3) out[c.ccn3] = c.iso3;
  for (const [n, iso] of Object.entries(ATLAS_NAME_TO_ISO3)) out[n] = iso;
  return out;
}

// Google News queries for names that collide with other things (US states,
// people, other countries). Everything else is just the quoted common name.
const QUERY_OVERRIDES: Record<string, string> = {
  GEO: '"Georgia" (Tbilisi OR Georgian)',
  JOR: '"Jordan" (Amman OR Jordanian)',
  TCD: '"Chad" (Ndjamena OR Chadian)',
  NER: '"Niger" (Niamey OR Nigerien)',
  GIN: '"Guinea" (Conakry OR Guinean) -Bissau -Papua -Equatorial',
  TUR: '(Turkey OR Türkiye) (Ankara OR Erdogan OR Turkish)',
  COG: '"Republic of the Congo" OR Brazzaville',
  COD: '"DR Congo" OR "Democratic Republic of Congo" OR Kinshasa',
  DMA: '"Dominica" Roseau',
  USA: '"United States" OR "White House" OR Pentagon', // not bare Washington: the state and its sports teams flood it
  GBR: '"United Kingdom" OR Britain OR UK',
  PSE: 'Palestine OR Gaza OR "West Bank"',
  UNK: 'Kosovo',
  PRK: '"North Korea" OR Pyongyang',
  KOR: '"South Korea" OR Seoul',
  CIV: '"Ivory Coast" OR "Côte d\'Ivoire"',
  MMR: 'Myanmar OR Burma',
  CZE: 'Czechia OR "Czech Republic"',
  MKD: '"North Macedonia"',
  SWZ: 'Eswatini',
  TLS: '"Timor-Leste" OR "East Timor"',
};

export function newsQueryFor(c: CountryMeta): string {
  return QUERY_OVERRIDES[c.iso3] ?? `"${c.name}"`;
}
