// Registry of jurisdictions monitored by the Abu Dhabi Global Intelligence
// Platform. Structured after the technical spec's target-market tiers:
//   Tier 1 — Primary Outflow Markets (High Alert priority)
//   Tier 2 — Primary Competitor Hubs (Monitoring priority)
//   Tier 3 — Strategic SPV / Foundation jurisdictions
//   Tier 0 — Home base (Abu Dhabi / UAE — the destination, not a flight risk)
//
// Each carries the wealth-concentration figures from the spec (UHNWI/HNWI
// populations, 2025 net millionaire flow, key wealth structures) plus the
// ISO3 (World Bank), a Google-News query, and a compact matcher term reused to
// build the policy / social / corporate signal queries.
//
// The UHNWI / HNWI / netFlow counts are hand-typed and unsourced (they disagree
// with Henley 2025), so the client no longer displays them and the WFVI score
// no longer uses flowDir. They stay here only as reference; flowMagnitude is unused.
export type Tier = 0 | 1 | 2 | 3;

export interface WealthProfile {
  /** UHNWI population ($30M+), display string. */
  uhnwi: string;
  /** HNWI population ($1M+), display string. */
  hnwi: string;
  /** 2025 net millionaire flow, display string. */
  netFlow: string;
  /** Direction of the net millionaire flow. */
  flowDir: 'outflow' | 'inflow' | 'neutral';
  /** Approx. magnitude of the flow (millionaires/yr) for prediction weighting. */
  flowMagnitude: number;
  /** Key wealth structures used in this jurisdiction. */
  structures: string[];
}

export interface CountryConfig {
  name: string;
  iso3: string;
  region: string;
  tier: Tier;
  /** Seed vulnerability (0-100) reflecting the tier's structural flight pressure. */
  baseVulnerability: number;
  wealth: WealthProfile;
  /** Corporate registry watched for SPV / entity formation signals. */
  registry?: string;
  /** True for jurisdictions covered by the UK Hansard policy feed. */
  hansard?: boolean;
  /** True for EU member states (EU Legislative Observatory relevance). */
  euMember?: boolean;
  /** Main high-impact-feed query. */
  query: string;
  /** Compact country matcher, reused to build signal / policy queries. */
  term: string;
}

export const COUNTRIES: CountryConfig[] = [
  // ---- Tier 0 — Home base -------------------------------------------------
  {
    name: 'United Arab Emirates',
    iso3: 'ARE',
    region: 'Middle East',
    tier: 0,
    baseVulnerability: 14,
    wealth: {
      uhnwi: '~7,500',
      hnwi: '202K',
      netFlow: '+9,800 (Inflow)',
      flowDir: 'inflow',
      flowMagnitude: 9800,
      structures: ['ADGM Foundations', 'DIFC Trusts', 'Family Offices'],
    },
    term: '("United Arab Emirates" OR UAE OR "Abu Dhabi" OR Dubai)',
    query:
      '("United Arab Emirates" OR UAE OR "Abu Dhabi" OR Dubai) (investment OR "sovereign fund" OR ADQ OR Mubadala OR ADIA OR deal OR IPO OR "family office" OR AI)',
  },

  // ---- Tier 1 — Primary Outflow Markets (High Alert) ----------------------
  {
    name: 'United Kingdom',
    iso3: 'GBR',
    region: 'Europe',
    tier: 1,
    baseVulnerability: 78,
    hansard: true,
    wealth: {
      uhnwi: '~25,000',
      hnwi: '2.5M',
      netFlow: '-16,500 (Outflow)',
      flowDir: 'outflow',
      flowMagnitude: 16500,
      structures: ['Family Offices', 'Trusts'],
    },
    term: '("United Kingdom" OR Britain OR London)',
    query:
      '("United Kingdom" OR Britain OR London) ("non-dom" OR "wealth tax" OR "capital gains" OR "family office" OR IPO OR investment OR relocation OR fund)',
  },
  {
    name: 'China',
    iso3: 'CHN',
    region: 'Asia-Pacific',
    tier: 1,
    baseVulnerability: 64,
    wealth: {
      uhnwi: '~55,000',
      hnwi: '6.2M',
      netFlow: '-7,800 to -15,200 (Outflow)',
      flowDir: 'outflow',
      flowMagnitude: 15200,
      structures: ['Corporate Vehicles', 'Offshore Trusts'],
    },
    term: '(China OR Beijing OR Shanghai OR Chinese)',
    query:
      'China ("capital flight" OR "wealth migration" OR entrepreneur OR "family office" OR emigration OR offshore OR investment OR Singapore)',
  },
  {
    name: 'India',
    iso3: 'IND',
    region: 'Asia-Pacific',
    tier: 1,
    baseVulnerability: 56,
    wealth: {
      uhnwi: '~20,000',
      hnwi: '849K',
      netFlow: '-3,500 to -4,300 (Outflow)',
      flowDir: 'outflow',
      flowMagnitude: 4300,
      structures: ['Family Offices'],
    },
    term: '(India OR Mumbai OR "GIFT City")',
    query:
      'India ("wealth migration" OR "family office" OR "Golden Visa" OR emigration OR "GIFT City" OR investment OR IPO OR UAE OR relocation)',
  },
  {
    name: 'France',
    iso3: 'FRA',
    region: 'Europe',
    tier: 1,
    baseVulnerability: 66,
    euMember: true,
    wealth: {
      uhnwi: '~17,000',
      hnwi: '2.8M',
      netFlow: 'Negative (Outflow)',
      flowDir: 'outflow',
      flowMagnitude: 3000,
      structures: ['Foundations'],
    },
    term: '(France OR Paris OR French)',
    query:
      'France ("wealth tax" OR "capital gains" OR taxation OR "family office" OR emigration OR relocation OR investment OR Zucman)',
  },
  {
    name: 'Germany',
    iso3: 'DEU',
    region: 'Europe',
    tier: 1,
    baseVulnerability: 60,
    euMember: true,
    wealth: {
      uhnwi: '~27,000',
      hnwi: '2.6M',
      netFlow: 'Negative (Outflow)',
      flowDir: 'outflow',
      flowMagnitude: 2700,
      structures: ['Single Family Offices'],
    },
    term: '(Germany OR Berlin OR German)',
    query:
      'Germany ("wealth tax" OR "inheritance tax" OR "family office" OR Mittelstand OR relocation OR emigration OR investment OR taxation)',
  },

  // ---- Tier 2 — Primary Competitor Hubs (Monitoring) ----------------------
  {
    name: 'United States of America',
    iso3: 'USA',
    region: 'North America',
    tier: 2,
    baseVulnerability: 30,
    wealth: {
      uhnwi: '207,000',
      hnwi: '22.7M',
      netFlow: '+7,500 (Inflow)',
      flowDir: 'inflow',
      flowMagnitude: 7500,
      structures: ['Delaware LLCs', 'Trusts'],
    },
    registry: 'Delaware Division of Corporations',
    term: '("United States" OR U.S. OR American)',
    query:
      '("United States" OR U.S.) ("sovereign wealth" OR "private equity" OR "family office" OR "AI investment" OR IPO OR fund OR Gulf OR acquisition)',
  },
  {
    name: 'Switzerland',
    iso3: 'CHE',
    region: 'Europe',
    tier: 2,
    baseVulnerability: 25,
    wealth: {
      uhnwi: '~14,000',
      hnwi: '1.0M',
      netFlow: 'Positive (Inflow)',
      flowDir: 'inflow',
      flowMagnitude: 1500,
      structures: ['Foundations'],
    },
    term: '(Switzerland OR Swiss OR Geneva OR Zurich)',
    query:
      'Switzerland (banking OR "wealth management" OR "family office" OR Pictet OR "Partners Group" OR investment OR fund OR relocation)',
  },
  {
    name: 'Singapore',
    iso3: 'SGP',
    region: 'Asia-Pacific',
    tier: 2,
    baseVulnerability: 22,
    wealth: {
      uhnwi: 'N/A',
      hnwi: '294K',
      netFlow: 'Positive (Inflow)',
      flowDir: 'inflow',
      flowMagnitude: 3400,
      structures: ['VCCs', 'Family Offices'],
    },
    term: '(Singapore OR Temasek OR GIC OR MAS)',
    query:
      'Singapore (Temasek OR GIC OR "family office" OR VCC OR investment OR fund OR fintech OR wealth OR relocation)',
  },
  {
    name: 'Italy',
    iso3: 'ITA',
    region: 'Europe',
    tier: 2,
    baseVulnerability: 34,
    euMember: true,
    wealth: {
      uhnwi: 'N/A',
      hnwi: '1.3M',
      netFlow: '+3,600 (Inflow)',
      flowDir: 'inflow',
      flowMagnitude: 3600,
      structures: ['Corporate Structures', 'Flat-tax regime'],
    },
    term: '(Italy OR Rome OR Milan OR Italian)',
    query:
      'Italy ("flat tax" OR "non-dom" OR "family office" OR relocation OR investment OR wealth OR "resident non-domiciled")',
  },
  {
    name: 'Saudi Arabia',
    iso3: 'SAU',
    region: 'Middle East',
    tier: 2,
    baseVulnerability: 28,
    wealth: {
      uhnwi: 'N/A',
      hnwi: '317K',
      netFlow: '+2,400 (Inflow)',
      flowDir: 'inflow',
      flowMagnitude: 2400,
      structures: ['Family Offices'],
    },
    term: '("Saudi Arabia" OR Riyadh OR PIF)',
    query:
      '("Saudi Arabia" OR Riyadh OR PIF) (investment OR "sovereign fund" OR "Vision 2030" OR NEOM OR "family office" OR IPO OR deal)',
  },

  // ---- Tier 3 — Strategic SPV / Foundation jurisdictions ------------------
  {
    name: 'Luxembourg',
    iso3: 'LUX',
    region: 'Europe',
    tier: 3,
    baseVulnerability: 30,
    euMember: true,
    registry: 'RCSL (Registre de Commerce)',
    wealth: {
      uhnwi: 'N/A',
      hnwi: '46K',
      netFlow: 'Neutral',
      flowDir: 'neutral',
      flowMagnitude: 0,
      structures: ['SPVs', 'Fund Domiciliation'],
    },
    term: '(Luxembourg)',
    query:
      'Luxembourg (fund OR SPV OR domiciliation OR "asset management" OR RCSL OR investment OR "family office")',
  },
  {
    name: 'Ireland',
    iso3: 'IRL',
    region: 'Europe',
    tier: 3,
    baseVulnerability: 32,
    euMember: true,
    registry: 'CRO (Companies Registration Office)',
    wealth: {
      uhnwi: 'N/A',
      hnwi: '215K',
      netFlow: 'Neutral',
      flowDir: 'neutral',
      flowMagnitude: 0,
      structures: ['Section 110 SPVs', 'Holding Companies'],
    },
    term: '(Ireland OR Dublin)',
    query:
      'Ireland ("Section 110" OR SPV OR fund OR "special purpose" OR investment OR incorporation OR "family office")',
  },
  {
    name: 'Netherlands',
    iso3: 'NLD',
    region: 'Europe',
    tier: 3,
    baseVulnerability: 34,
    euMember: true,
    registry: 'KVK (Chamber of Commerce)',
    wealth: {
      uhnwi: 'N/A',
      hnwi: '1.3M',
      netFlow: 'Neutral',
      flowDir: 'neutral',
      flowMagnitude: 0,
      structures: ['Holding Companies (BV)', 'UBO Register'],
    },
    term: '(Netherlands OR Dutch OR Amsterdam)',
    query:
      'Netherlands ("holding company" OR BV OR UBO OR SPV OR fund OR investment OR "family office" OR relocation)',
  },
  {
    name: 'Hong Kong',
    iso3: 'HKG',
    region: 'Asia-Pacific',
    tier: 3,
    baseVulnerability: 48,
    registry: 'Companies Registry',
    wealth: {
      uhnwi: 'N/A',
      hnwi: '629K',
      netFlow: 'Negative (Outflow)',
      flowDir: 'outflow',
      flowMagnitude: 1300,
      structures: ['Asia-Pacific Holdings', 'Family Offices'],
    },
    term: '("Hong Kong")',
    query:
      '"Hong Kong" ("family office" OR incorporation OR "capital flight" OR relocation OR fund OR investment OR emigration OR wealth)',
  },
];

export const COUNTRY_NAMES = COUNTRIES.map((c) => c.name);

/** Lookup by display name. */
export const COUNTRY_BY_NAME: Record<string, CountryConfig> = Object.fromEntries(
  COUNTRIES.map((c) => [c.name, c]),
);

/** The primary destination the platform positions against (home base). */
export const HOME_COUNTRY = 'United Arab Emirates';
