// Tag free text (Telegram posts, headlines) with the countries it mentions:
// country names, demonyms ("Ukrainian"), capitals, plus a few unambiguous
// actors and places that stand in for a country in news copy.
import countries from 'world-countries';
import { BY_ISO3, TRACKED } from './countryIndex';

// Names that are also common words / other things — never matched alone.
const AMBIGUOUS = new Set(['georgia', 'jordan', 'chad', 'guinea', 'turkey', 'china', 'dominica', 'niger']);

const EXTRA: Record<string, string[]> = {
  USA: ['U.S.', 'US', 'USA', 'Washington', 'White House', 'Pentagon', 'Trump', 'Americans'],
  GBR: ['UK', 'Britain', 'British', 'London', 'Downing Street'],
  RUS: ['Kremlin', 'Moscow', 'Putin', 'Russian'],
  UKR: ['Kyiv', 'Kiev', 'Zelensky', 'Zelenskyy'],
  ISR: ['IDF', 'Netanyahu', 'Knesset', 'Israeli'],
  PSE: ['Gaza', 'West Bank', 'Hamas', 'Palestinian', 'Palestinians'],
  LBN: ['Hezbollah', 'Beirut'],
  YEM: ['Houthi', 'Houthis', 'Sanaa'],
  IRN: ['Tehran', 'IRGC', 'Iranian'],
  CHN: ['China', 'Beijing', 'PLA', 'Chinese', 'Xi Jinping'],
  TWN: ['Taiwan', 'Taipei', 'Taiwanese'],
  PRK: ['North Korea', 'Pyongyang', 'Kim Jong Un'],
  KOR: ['South Korea', 'Seoul'],
  SYR: ['Damascus', 'Syrian'],
  AFG: ['Taliban', 'Kabul'],
  TUR: ['Turkey', 'Türkiye', 'Ankara', 'Erdogan', 'Turkish'],
  GEO: ['Tbilisi', 'Georgian'],
  JOR: ['Amman', 'Jordanian'],
  TCD: ['Ndjamena', "N'Djamena", 'Chadian'],
  NER: ['Niamey', 'Nigerien'],
  GIN: ['Conakry', 'Guinean'],
  COD: ['DR Congo', 'DRC', 'Kinshasa', 'Congolese', 'M23'],
  SDN: ['Khartoum', 'RSF', 'Sudanese'],
  SAU: ['Riyadh', 'Saudi'],
  ARE: ['UAE', 'Abu Dhabi', 'Dubai', 'Emirati'],
};

interface Matcher {
  iso3: string;
  re: RegExp;
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function buildMatchers(): Matcher[] {
  const byIso = new Map<string, Set<string>>();
  const add = (iso: string, term: string | undefined) => {
    if (!term || term.length < 3 && !/^[A-Z]{2,3}$/.test(term)) return;
    if (!BY_ISO3[iso]) return;
    if (!byIso.has(iso)) byIso.set(iso, new Set());
    byIso.get(iso)!.add(term);
  };
  const tracked = new Set(TRACKED.map((c) => c.iso3));
  for (const c of countries) {
    if (!tracked.has(c.cca3)) continue;
    const name = c.name.common;
    if (!AMBIGUOUS.has(name.toLowerCase())) add(c.cca3, name);
    if (c.name.official !== name && !AMBIGUOUS.has(c.name.official.toLowerCase())) add(c.cca3, c.name.official);
    const dem = c.demonyms?.eng?.m;
    if (dem && dem.length > 4) add(c.cca3, dem);
    const cap = c.capital?.[0];
    if (cap && cap.length > 3) add(c.cca3, cap);
  }
  for (const [iso, terms] of Object.entries(EXTRA)) for (const t of terms) add(iso, t);

  const out: Matcher[] = [];
  for (const [iso3, terms] of byIso) {
    // Short all-caps codes (US, UK, IDF) must match case-sensitively.
    const upper = [...terms].filter((t) => /^[A-Z.]{2,5}$/.test(t));
    const words = [...terms].filter((t) => !/^[A-Z.]{2,5}$/.test(t));
    const wordRe = words.length ? new RegExp(`(?<![\\p{L}])(?:${words.map(esc).join('|')})(?![\\p{L}])`, 'iu') : null;
    const upperRe = upper.length ? new RegExp(`(?<![\\p{L}.])(?:${upper.map(esc).join('|')})(?![\\p{L}])`, 'u') : null;
    if (wordRe) out.push({ iso3, re: wordRe });
    if (upperRe) out.push({ iso3, re: upperRe });
  }
  return out;
}

const MATCHERS = buildMatchers();

/** Every country mention with where it starts in the text (earliest per country). */
export function tagMentions(text: string): { iso3: string; index: number; length: number }[] {
  const hits = new Map<string, { index: number; length: number }>();
  for (const m of MATCHERS) {
    const r = m.re.exec(text);
    if (r) {
      const prev = hits.get(m.iso3);
      if (!prev || r.index < prev.index) hits.set(m.iso3, { index: r.index, length: r[0].length });
    }
  }
  return [...hits.entries()].map(([iso3, h]) => ({ iso3, ...h })).sort((a, b) => a.index - b.index);
}

/** Countries mentioned in the text, most specific first (max 4). */
export function tagCountries(text: string): string[] {
  const hits = new Map<string, number>();
  for (const m of MATCHERS) {
    const r = m.re.exec(text);
    if (r) {
      const prev = hits.get(m.iso3);
      if (prev == null || r.index < prev) hits.set(m.iso3, r.index);
    }
  }
  // Earliest mention first: the lead country of a story is usually named first.
  return [...hits.entries()]
    .sort((a, b) => a[1] - b[1])
    .map(([iso]) => iso)
    .slice(0, 4);
}
