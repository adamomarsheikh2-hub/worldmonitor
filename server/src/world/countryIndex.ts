// Static registry of every country (mledoze/countries via `world-countries`).
// Gives each country stable codes (ISO3 / ISO numeric used by the globe atlas),
// names (incl. German), capital, region, languages and currencies — the
// neutral backbone the all-country features hang off.
import countries from 'world-countries';

// Language names in German (CLDR via Intl); the few it lacks are listed here.
const LANG_DE = new Intl.DisplayNames(['de'], { type: 'language', fallback: 'none' });
const LANG_DE_EXTRA: Record<string, string> = {
  bjz: 'Belize-Kreolisch', zdj: 'Komorisch', ber: 'Berberisch', mey: 'Hassania', pov: 'Guineabissauisches Kreol',
  hgm: 'Khoekhoegowab', kwn: 'Kwangali', smi: 'Samisch', nzs: 'Neuseeländische Gebärdensprache', bwg: 'Chibarwe',
  kck: 'Kalanga', khi: 'Khoisan', ndc: 'Ndau', toi: 'Tonga', zib: 'Simbabwische Gebärdensprache',
};
const languageDe = (code: string, en: string): string => {
  try {
    return LANG_DE_EXTRA[code] ?? LANG_DE.of(code) ?? en;
  } catch {
    return en;
  }
};

// Where the bundled currency list is out of date or in the wrong order (the first
// one is the rate shown): Cuba dropped the CUC in 2021, Sierra Leone redenominated
// in 2022, Zimbabwe uses the ZiG since 2024, Bulgaria the euro since January 2026,
// the Palestinian territories use the shekel, and Micronesia (blank) the US dollar.
const CURRENCY_FIX: Record<string, [code: string, name: string, symbol: string][]> = {
  BGR: [['EUR', 'Euro', '€']],
  CUB: [['CUP', 'Cuban peso', '$']],
  FSM: [['USD', 'United States dollar', '$']],
  PSE: [['ILS', 'Israeli new shekel', '₪'], ['JOD', 'Jordanian dinar', 'JD']],
  SLE: [['SLE', 'Sierra Leonean leone', 'Le']],
  ZWE: [['ZWG', 'Zimbabwe Gold', 'ZiG'], ['USD', 'United States dollar', '$']],
  ESH: [['MAD', 'Moroccan dirham', 'DH'], ['DZD', 'Algerian dinar', 'دج'], ['MRU', 'Mauritanian ouguiya', 'UM']],
};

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
  languagesDe: string[];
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
    languagesDe: Object.entries(c.languages ?? {}).map(([code, en]) => languageDe(code, en)),
    currencies:
      CURRENCY_FIX[c.cca3]?.map(([code, name, symbol]) => ({ code, name, symbol })) ??
      Object.entries(c.currencies ?? {}).map(([code, v]) => ({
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
