// Registry of profiled countries for ingestion: ISO3 (World Bank) + a
// UAE-lens Google News query targeting finance / strategic coverage.
export interface CountryConfig {
  name: string;
  iso3: string;
  region: string;
  /** Main high-impact-feed query. */
  query: string;
  /** Compact country matcher, reused to build signals/intelligence queries. */
  term: string;
}

export const COUNTRIES: CountryConfig[] = [
  {
    name: 'United Arab Emirates',
    iso3: 'ARE',
    region: 'Middle East',
    term: '("United Arab Emirates" OR UAE OR "Abu Dhabi" OR Dubai)',
    query:
      '("United Arab Emirates" OR UAE OR "Abu Dhabi" OR Dubai) (investment OR "sovereign fund" OR ADQ OR Mubadala OR ADIA OR deal OR IPO OR "family office" OR AI)',
  },
  {
    name: 'Saudi Arabia',
    iso3: 'SAU',
    region: 'Middle East',
    term: '("Saudi Arabia" OR Riyadh OR PIF)',
    query:
      '("Saudi Arabia" OR Riyadh OR PIF) (investment OR "sovereign fund" OR deal OR "Vision 2030" OR NEOM OR IPO OR AI)',
  },
  {
    name: 'Singapore',
    iso3: 'SGP',
    region: 'Asia-Pacific',
    term: '(Singapore OR Temasek OR GIC OR MAS)',
    query:
      'Singapore (Temasek OR GIC OR "family office" OR investment OR fund OR fintech OR deal OR wealth)',
  },
  {
    name: 'United States of America',
    iso3: 'USA',
    region: 'North America',
    term: '("United States" OR U.S. OR American)',
    query:
      '("United States" OR U.S.) ("sovereign wealth" OR "private equity" OR "AI investment" OR IPO OR fund OR acquisition OR Gulf)',
  },
  {
    name: 'Switzerland',
    iso3: 'CHE',
    region: 'Europe',
    term: '(Switzerland OR Swiss OR Geneva OR Zurich)',
    query:
      'Switzerland (banking OR "wealth management" OR "family office" OR Pictet OR "Partners Group" OR investment OR fund)',
  },
  {
    name: 'United Kingdom',
    iso3: 'GBR',
    region: 'Europe',
    term: '("United Kingdom" OR Britain OR London)',
    query:
      '("United Kingdom" OR Britain OR London) (investment OR "family office" OR "non-dom" OR IPO OR fund OR fintech OR deal)',
  },
  {
    name: 'India',
    iso3: 'IND',
    region: 'Asia-Pacific',
    term: '(India OR Mumbai OR "GIFT City")',
    query:
      'India (investment OR IPO OR "GIFT City" OR fund OR fintech OR deal OR sovereign OR CEPA OR UAE)',
  },
];

export const COUNTRY_NAMES = COUNTRIES.map((c) => c.name);
