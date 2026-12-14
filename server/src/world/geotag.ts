// Tag free text (Telegram posts, headlines) with the countries it mentions:
// country names, demonyms ("Ukrainian"), capitals, plus a few unambiguous
// actors and places that stand in for a country in news copy.
import countries from 'world-countries';
import { BY_ISO3, TRACKED } from './countryIndex';

// Names that are also common words / other things — never matched alone.
const AMBIGUOUS = new Set(['georgia', 'jordan', 'chad', 'guinea', 'turkey', 'china', 'dominica', 'niger']);

const EXTRA: Record<string, string[]> = {
  USA: ['U.S.', 'US', 'USA', 'White House', 'Pentagon', 'Trump', 'Americans'],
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
  VNM: ['Vietnamese', 'Hanoi', 'Ho Chi Minh City'],
  NGA: ['Nigerian', 'Lagos', 'Abuja', 'Benin City'],
};

// People and organisations stand for a country in a headline but don't make
// it the story's lead country ("Trump praises Kazakhstan deal" is about Kazakhstan).
const ACTOR_ALIASES = new Set(
  ['Trump', 'White House', 'Pentagon', 'Kremlin', 'Putin', 'Zelensky', 'Zelenskyy', 'IDF', 'Netanyahu', 'Knesset', 'Hamas',
    'Hezbollah', 'Houthi', 'Houthis', 'IRGC', 'PLA', 'Xi Jinping', 'Kim Jong Un', 'Taliban', 'Erdogan', 'M23', 'RSF', 'Downing Street'].map((s) => s.toLowerCase()),
);
/** True when the matched text is a person or organisation alias, not a place or nationality. */
export const isActorAlias = (matched: string): boolean => ACTOR_ALIASES.has(matched.toLowerCase());

/** "Benin City" is in Nigeria: a Benin match inside it is not Benin. */
function dropShadowed<T extends { index: number }>(hits: Map<string, T>): void {
  const ben = hits.get('BEN');
  const nga = hits.get('NGA');
  if (ben && nga && ben.index === nga.index) hits.delete('BEN');
}

interface Matcher {
  iso3: string;
  /** First match in the text, or null. */
  find: (text: string) => RegExpExecArray | null;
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
    // "South Sudan" is not Sudan: a name right after "South " / "North " belongs
    // to the compound name's own country (its term starts at "South"/"North").
    const wordRe = words.length
      ? new RegExp(`(?<![\\p{L}])(?<!\\bSouth\\s)(?<!\\bNorth\\s)(?:${words.map(esc).join('|')})(?![\\p{L}])`, 'iu')
      : null;
    const upperRe = upper.length ? new RegExp(`(?<![\\p{L}.])(?:${upper.map(esc).join('|')})(?![\\p{L}])`, 'u') : null;
    if (wordRe) out.push({ iso3, find: (t) => wordRe.exec(t) });
    if (upperRe) out.push({ iso3, find: (t) => upperRe.exec(t) });
  }
  return out;
}

// "Washington" alone is as often the US state, a sports team (Commanders,
// Huskies, Wizards) or a road report as the US government, so it counts for
// the USA only in political phrasing: "Washington says / warns / and Beijing",
// "Beijing and Washington", "WASHINGTON (Reuters) -", or "in/to Washington"
// in a headline with diplomatic or government words.
const CAPITALS = 'Beijing|Moscow|Kyiv|Kiev|Tehran|Seoul|Tokyo|Pyongyang|Brussels|London|Paris|Berlin|New Delhi|Delhi|Islamabad|Riyadh|Ankara|Caracas|Havana|Ottawa|Mexico City|Taipei|Jerusalem|Cairo|Doha|Kabul|Baghdad|Damascus|Beirut|Hanoi|Manila|Canberra|Brasilia|Bogota|Bogotá';
const WASHINGTON_NOT = '(?!\\s*(?:State|state|County|county|Commanders|Wizards|Capitals|Nationals|Mystics|Spirit|Huskies|Cougars|Post|Square|Heights|Monument|Dulles|Examiner|Free Beacon|Times|University|Football|Basketball)\\b)';
const WASHINGTON_VERB =
  'says|said|say|warns|warned|urges|urged|accuses|accused|blames|demands|wants|rejects|rejected|condemns|condemned|imposes|imposed|sanctions|announces|announced|threatens|threatened|insists|pledges|pressures|pushes|backs|approves|weighs|signals|slams|vows|seeks|agrees|denies|confirms|responds|calls on|is pressing|has warned|and (?:' + CAPITALS + ')';
const POLITICAL_CONTEXT =
  /talks|summit|meeting|visit|envoy|ambassador|official|minister|president|leaders|delegation|treaty|agreement|deal|sanction|tariff|congress|senate|lawmakers|administration|diplomat|negotiat|military aid|state department|trump|biden|white house|pentagon/i;
const WASHINGTON_DIRECT = new RegExp(
  `(?<![\\p{L}])Washington${WASHINGTON_NOT}(?=,?\\s+(?:${WASHINGTON_VERB})(?![\\p{L}]))` +
    `|(?<=(?:${CAPITALS})(?:\\s+and\\s+|\\s*-\\s*|\\s*–\\s*))Washington(?![\\p{L}])` +
    `|(?<![\\p{L}])Washington(?=\\s*-\\s*(?:${CAPITALS}))` +
    `|(?<![\\p{L}])WASHINGTON(?=\\s*(?:\\(|—|–|-\\s|,\\s*D\\.?C))`,
  'u',
);
const WASHINGTON_IN = new RegExp(`(?<=(?:in|to|from|with|visits?|visited)\\s+)Washington${WASHINGTON_NOT}(?![\\p{L}])`, 'u');

/** Political "Washington" (standing for the US government) in the text, or null. */
function washington(text: string): RegExpExecArray | null {
  const direct = WASHINGTON_DIRECT.exec(text);
  if (direct) return direct;
  const inCity = WASHINGTON_IN.exec(text);
  return inCity && POLITICAL_CONTEXT.test(text) ? inCity : null;
}

const MATCHERS = buildMatchers();
MATCHERS.push({ iso3: 'USA', find: washington });

/** Every country mention with where it starts in the text (earliest per country). */
export function tagMentions(text: string): { iso3: string; index: number; length: number }[] {
  const hits = new Map<string, { index: number; length: number }>();
  for (const m of MATCHERS) {
    const r = m.find(text);
    if (r) {
      const prev = hits.get(m.iso3);
      if (!prev || r.index < prev.index) hits.set(m.iso3, { index: r.index, length: r[0].length });
    }
  }
  dropShadowed(hits);
  return [...hits.entries()].map(([iso3, h]) => ({ iso3, ...h })).sort((a, b) => a.index - b.index);
}

/** Countries mentioned in the text, most specific first (max 4). */
export function tagCountries(text: string): string[] {
  const hits = new Map<string, number>();
  for (const m of MATCHERS) {
    const r = m.find(text);
    if (r) {
      const prev = hits.get(m.iso3);
      if (prev == null || r.index < prev) hits.set(m.iso3, r.index);
    }
  }
  const idx = new Map([...hits].map(([k, v]) => [k, { index: v }]));
  dropShadowed(idx);
  for (const k of [...hits.keys()]) if (!idx.has(k)) hits.delete(k);
  // Earliest mention first: the lead country of a story is usually named first.
  return [...hits.entries()]
    .sort((a, b) => a[1] - b[1])
    .map(([iso]) => iso)
    .slice(0, 4);
}
