// Tag free text (Telegram posts, headlines) with the countries it mentions:
// country names, demonyms ("Ukrainian"), capitals, plus a few unambiguous
// actors and places that stand in for a country in news copy.
import countries from 'world-countries';
import { BY_ISO3, TRACKED } from './countryIndex';

// Names that are also common words / other things — never matched alone.
// ("niger" gets its own matcher below, which skips the Niger Delta and river.)
const AMBIGUOUS = new Set(['georgia', 'jordan', 'chad', 'guinea', 'turkey', 'china', 'dominica', 'niger']);
// Capitals that are more often another place or thing (the Australian state, the
// US university, the Ontario city, the county in New York).
const CAPITAL_SKIP = new Set(['Victoria', 'San José', 'Georgetown', 'Kingston', 'Kingstown', 'Nassau', 'Hamilton', 'Stanley', 'Monaco', 'San Marino', 'Moroni', 'Wellington']);

const EXTRA: Record<string, string[]> = {
  USA: ['U.S.', 'US', 'USA', 'White House', 'Pentagon', 'Trump', 'Americans'],
  GBR: ['UK', 'Scottish', 'Welsh', 'Britain', 'British', 'London', 'Downing Street', 'England', 'Scotland', 'Wales', 'Northern Ireland'],
  MMR: ['Burma'],
  TLS: ['East Timor'],
  RUS: ['Kremlin', 'Moscow', 'Putin', 'Russian', 'Kursk', 'Belgorod', 'Bryansk', 'Taganrog', 'Dagestan', 'Chechnya', 'Novosibirsk', 'Perm region', 'Lavrov'],
  UKR: ['Kyiv', 'Kiev', 'Zelensky', 'Zelenskyy', 'Kharkiv', 'Kharkov', 'Odesa', 'Odessa', 'Zaporizhzhia', 'Zaporizhia', 'Donetsk', 'Luhansk', 'Kherson', 'Dnipro', 'Lviv',
    'Mykolaiv', 'Pokrovsk', 'Donbas', 'Crimea', 'Chernihiv', 'Poltava', 'Kryvyi Rih', 'Kramatorsk', 'Verkhovna Rada'],
  ISR: ['IDF', 'Netanyahu', 'Knesset', 'Israeli', 'Tel Aviv', 'Haifa'],
  PSE: ['Gaza', 'West Bank', 'Hamas', 'Palestinian', 'Palestinians', 'Rafah', 'Khan Younis', 'Jenin', 'Nablus', 'Ramallah'],
  LBN: ['Hezbollah', 'Beirut'],
  YEM: ['Houthi', 'Houthis', 'Sanaa', "Sana'a", 'Hodeidah', 'Taiz'],
  IRN: ['Tehran', 'IRGC', 'Iranian', 'Isfahan', 'Shiraz', 'Tabriz', 'Mashhad', 'Bandar Abbas', 'Araghchi', 'Pezeshkian'],
  IRQ: ['Mosul', 'Basra', 'Erbil', 'Kirkuk', "Kata'ib Hezbollah", 'Kata’ib Hezbollah', 'Kataib Hezbollah'],
  BIH: ['Bosnia', 'Bosnian', 'Republika Srpska', 'Dodik'],
  CHN: ['China', 'Beijing', 'PLA', 'Chinese', 'Xi Jinping', 'Shanghai', 'Xinjiang', 'Tibet', 'Shenzhen', 'Hong Kong'],
  TWN: ['Taiwan', 'Taipei', 'Taiwanese'],
  PRK: ['North Korea', 'N. Korea', 'N. Korean', 'Pyongyang', 'Kim Jong Un'],
  KOR: ['South Korea', 'S. Korea', 'S. Korean', 'Seoul'],
  SYR: ['Damascus', 'Syrian', 'Aleppo', 'Idlib', 'Homs', 'Latakia'],
  ETH: ['Tigray', 'Amhara', 'Oromia'],
  PAK: ['Balochistan', 'Khyber Pakhtunkhwa', 'Karachi', 'Lahore', 'Peshawar', 'Quetta'],
  IND: ['Mumbai', 'Kolkata', 'Manipur', 'Gujarat', 'Bengaluru', 'Chennai', 'Uttar Pradesh'],
  MEX: ['Sinaloa', 'Michoacan', 'Michoacán', 'Chiapas', 'Tijuana', 'Ciudad Juarez'],
  LBY: ['Benghazi', 'Misrata'],
  HTI: ['Port-au-Prince'],
  AFG: ['Taliban', 'Kabul'],
  TUR: ['Turkey', 'Türkiye', 'Ankara', 'Erdogan', 'Turkish', 'Istanbul'],
  GEO: ['Tbilisi', 'Georgian', 'Abkhazia', 'South Ossetia', 'Batumi'],
  JOR: ['Amman', 'Jordanian'],
  TCD: ['Ndjamena', "N'Djamena", 'Chadian'],
  NER: ['Niamey', 'Nigerien'],
  GIN: ['Conakry', 'Guinean'],
  COD: ['DR Congo', 'DRC', 'Kinshasa', 'Congolese', 'M23', 'North Kivu', 'South Kivu', 'Goma', 'Bukavu', 'Ituri'],
  SDN: ['Khartoum', 'RSF', 'Sudanese', 'Darfur', 'El Fasher', 'Omdurman', 'Kordofan', 'Port Sudan'],
  DMA: ['Dominica'],
  SAU: ['Riyadh', 'Saudi'],
  SOM: ['Lower Shabelle', 'Middle Shabelle', 'Baidoa', 'Kismayo'],
  ARE: ['Fujairah', 'Sharjah', 'UAE', 'Abu Dhabi', 'Dubai', 'Emirati'],
  VNM: ['Vietnamese', 'Hanoi', 'Ho Chi Minh City'],
  NGA: ['Nigerian', 'Lagos', 'Abuja', 'Benin City', 'Borno', 'Zamfara', 'Kaduna'],
};

// Regions and cities above that are distinctive places in their own right: the
// scorer keeps them when it compares two headlines for the same incident.
const REGIONS = new Set(
  ['Kharkiv', 'Kharkov', 'Odesa', 'Odessa', 'Zaporizhzhia', 'Zaporizhia', 'Donetsk', 'Luhansk', 'Kherson', 'Dnipro', 'Lviv', 'Mykolaiv', 'Pokrovsk', 'Donbas', 'Crimea',
    'Chernihiv', 'Poltava', 'Kryvyi Rih', 'Kramatorsk', 'Kursk', 'Belgorod', 'Bryansk', 'Taganrog', 'Dagestan', 'Chechnya', 'Novosibirsk', 'Perm region', 'Tel Aviv', 'Haifa', 'Rafah',
    'Khan Younis', 'Jenin', 'Nablus', 'Ramallah', 'Hodeidah', 'Taiz', 'Isfahan', 'Shiraz', 'Tabriz', 'Mashhad', 'Bandar Abbas', 'Mosul', 'Basra', 'Erbil', 'Kirkuk', 'Shanghai',
    'Xinjiang', 'Tibet', 'Shenzhen', 'Hong Kong', 'Aleppo', 'Idlib', 'Homs', 'Latakia', 'Tigray', 'Amhara', 'Oromia', 'Balochistan', 'Khyber Pakhtunkhwa', 'Karachi', 'Lahore',
    'Peshawar', 'Quetta', 'Mumbai', 'Kolkata', 'Manipur', 'Gujarat', 'Bengaluru', 'Chennai', 'Uttar Pradesh', 'Sinaloa', 'Michoacan', 'Michoacán', 'Chiapas', 'Tijuana',
    'Ciudad Juarez', 'Benghazi', 'Misrata', 'Istanbul', 'Abkhazia', 'South Ossetia', 'Batumi', 'North Kivu', 'South Kivu', 'Goma', 'Bukavu', 'Ituri', 'Darfur', 'El Fasher',
    'Omdurman', 'Kordofan', 'Port Sudan', 'Borno', 'Zamfara', 'Kaduna', 'Republika Srpska'].map((x) => x.toLowerCase()),
);
export const isRegion = (matched: string): boolean => REGIONS.has(matched.toLowerCase());

// People and organisations stand for a country in a headline but don't make
// it the story's lead country ("Trump praises Kazakhstan deal" is about Kazakhstan).
const ACTOR_ALIASES = new Set(
  ['Trump', 'White House', 'Pentagon', 'Kremlin', 'Putin', 'Zelensky', 'Zelenskyy', 'IDF', 'Netanyahu', 'Knesset', 'Hamas',
    'Hezbollah', 'Lavrov', 'Araghchi', 'Pezeshkian', 'Dodik', 'Houthi', 'Houthis', 'IRGC', 'PLA', 'Xi Jinping', 'Kim Jong Un', 'Taliban', 'Erdogan', 'M23', 'RSF', 'Downing Street'].map((s) => s.toLowerCase()),
);
/** True when the matched text is a person or organisation alias, not a place or nationality. */
export const isActorAlias = (matched: string): boolean => ACTOR_ALIASES.has(matched.toLowerCase());

/**
 * A country matched only inside another country's longer name is not a
 * mention of it: "Benin City" (Nigeria) is not Benin, "Democratic Republic of
 * the Congo" is not the Republic of the Congo, "Northern Ireland" is not Ireland.
 */
function dropShadowed<T extends { index: number; length: number }>(hits: Map<string, T>): void {
  const all = [...hits.entries()];
  for (const [iso, h] of all) {
    const inside = all.some(
      ([other, o]) => other !== iso && o.length > h.length && o.index <= h.index && o.index + o.length >= h.index + h.length,
    );
    if (inside) hits.delete(iso);
  }
}

// Terms that must be capitalised to count ("turkey farms" is poultry).
// "Polish" / "polish", "Togo" / "to go", "Danish" / "danish" the pastry.
const CASE_SENSITIVE = new Set(['Turkey', 'Polish', 'Togo', 'Danish', 'Chile', 'Homs', 'Goma']);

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
    // "Dominican" is the Dominican Republic, not Dominica.
    if (dem && dem.length > 4 && c.cca3 !== 'DMA') add(c.cca3, dem);
    const cap = c.capital?.[0];
    if (cap && cap.length > 3 && !CAPITAL_SKIP.has(cap)) add(c.cca3, cap);
  }
  for (const [iso, terms] of Object.entries(EXTRA)) for (const t of terms) add(iso, t);

  const out: Matcher[] = [];
  for (const [iso3, terms] of byIso) {
    // Short all-caps codes (US, UK, IDF) must match case-sensitively.
    const exact = (t: string) => /^[A-Z.]{2,5}$/.test(t) || CASE_SENSITIVE.has(t);
    const upper = [...terms].filter(exact);
    const words = [...terms].filter((t) => !exact(t));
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
// "Niger" alone is the country ("Niger coup", "in Niger"), except the Nigerian
// Niger Delta / Niger State and the river.
const NIGER = /(?<![\p{L}])Niger(?![\p{L}])(?!\s+(?:Delta|delta|State|state|River|river|Basin|basin)\b)/u;
if (BY_ISO3.NER && TRACKED.some((c) => c.iso3 === 'NER')) MATCHERS.push({ iso3: 'NER', find: (t) => NIGER.exec(t) });

// Countries that are also first names or a US state count only in phrasing that
// means the country. "Georgia" alone is the US state unless the Caucasus is named.
const push = (iso3: string, re: RegExp, when?: RegExp) => {
  if (TRACKED.some((c) => c.iso3 === iso3)) MATCHERS.push({ iso3, find: (t) => (when && !when.test(t) ? null : re.exec(t)) });
};
const STATE_NOUN = "(?:king|queen|crown prince|government|president|prime minister|foreign minister|army|military|parliament|capital|border|economy|ruling|opposition|junta|constitution|central bank|police|supreme court)";
const PLACE_PREP = '(?:in|into|to|from|near|across|via|between|neighbou?ring|of|and|with|against|over|leaves|visits)';
const dualUse = (name: string) =>
  new RegExp(
    `(?<=(?<![\\p{L}])${PLACE_PREP}\\s)${name}(?![\\p{L}])(?!\\s+\\p{Lu})|(?<![\\p{L}])${name}(?=['’]s\\s+${STATE_NOUN})|^${name}(?=\\s+(?:and|says|launches|signs|bans|rejects|condemns|closes|opens|declares|arrests|seeks|hosts|receives|expels|shoots|intercepts|to)\\s)|(?<![\\p{L}])${name}(?=,\\s+(?:Egypt|Israel|Syria|Iraq|Lebanon|Saudi|Sudan|Niger|Nigeria|Cameroon|Libya|Mali)(?![\\p{L}]))`,
    'u',
  );
push('JOR', dualUse('Jordan'), /^(?!.*(?:Michael Jordan|Air Jordan|Jordan Peterson|Jordan River|NBA|Jordan Bardella))/u);
push('TCD', dualUse('Chad'));
push('GIN', /(?<!(?:New|Equatorial|Papua New|of)\s)(?<![\p{L}])Guinea(?!-Bissau|\s+Bissau|\s+(?:pig|fowl|worm))(?![\p{L}])/u);
push('GEO', /(?<![\p{L}])Georgia(?![\p{L}])/u, /Tbilisi|Georgian Dream|Abkhaz|Ossetia|Batumi|Kobakhidze|Zourabichvili|Zurabishvili|Kavelashvili|Caucasus|Armenia|Azerbaijan|Georgian/u);

// Seas, gulfs and other geographic names that contain a country or demonym are
// not mentions of that country ("Indian Ocean", "Gulf of Mexico", "South China
// Sea"). Masked with spaces before matching, so match positions stay the same.
export const GEO_NAMES =
  /(?<![\p{L}])(?:Indian Ocean|Arabian (?:Sea|Gulf|Peninsula)|Persian Gulf|(?:South|East) China Sea|Gulf of (?:Mexico|Oman|Thailand|Guinea)|Sea of Japan|Philippine Sea|Andaman Sea|Irish Sea|Norwegian Sea|Japan Sea|Caribbean Sea|New Mexico|Mexican Gulf|Turkish Straits|Gulf of Aden|Libyan (?:Sea|Desert)|Arabian Desert|Spanish flu|Guinea worm|Indian Point)(?![\p{L}])/giu;
// International waters and chokepoints: a named place that is no country.
export const OPEN_WATERS =
  /(?<![\p{L}])(?:Hormuz|Red Sea|Gulf of Aden|Bab el-Mandeb|Bab al-Mandab|Black Sea|Mediterranean|Strait of Malacca|Malacca Strait|Taiwan Strait|Indian Ocean|Arabian Sea|Persian Gulf|South China Sea|East China Sea|Gulf of Oman|Gulf of Guinea|Atlantic|Pacific|Baltic Sea|North Sea|Caspian Sea|Suez Canal|English Channel)(?![\p{L}])/iu;
// Other phrases that contain a country, capital or demonym but don't refer to
// it: regions, people named after places, the Thanksgiving bird.
const NOT_PLACES =
  /(?<![\p{L}])(?:(?:The |the )?(?:Times of (?:Israel|India|Malta|Oman)|China Daily|South China Morning Post|Korea (?:Times|Herald)|Japan Times|Kyiv (?:Independent|Post)|Moscow Times|Tehran Times|India Today|Israel Hayom|Kuwait Times|Jordan Times|Sudan Tribune|Iran International|Agence France-Presse|France 24|Radio France|Bank of America|Voice of America|American Express|London Stock Exchange|Paris Agreement|Geneva Conventions?|Vienna Convention)|Panama City(?:,? (?:Beach|Fla|Florida|Dive|News Herald))|US(?=\s*\$)|American Samoa|American Indians?|Indian (?:River County|Wells|Land|Trail)|Georgian (?:Bay|era|architecture|mansion|townhouse|house)|Israel Adesanya|Israel Folau|Cuba Gooding|Jamaica Kincaid|India Walton|Ireland Baldwin|Brazil nuts?|French (?:fries|toast|bulldogs?|press|Open)|Swiss (?:cheese|army knife)|Danish pastr(?:y|ies)|Canada geese|Canada goose|(?:speaks?|speaking|spoken|in|learn(?:s|ing)?|fluent)\s+(?:Portuguese|Spanish|French|German|Russian|Chinese|Japanese|Turkish|Persian|Italian|Dutch|Georgian)(?=\s*(?:[.,;:]|$))|(?:Lebanon|Peru|Cuba|Mexico|Poland|Norway|China|Panama|Jordan),? (?:Pa|Tenn|Ohio|Ind|Indiana|Ill|Mo|Missouri|N\.H|N\.Y|Ore|Ky|Maine|Utah|County|Township|High School)|Latin Americans?|South Americans?|Central Americans?|Latin America|New England|New South Wales|Paris Hilton|Paris Jackson|Paris Saint-Germain|Thanksgiving turkeys?|turkey (?:farms?|farmers?|farming|flocks?|dinners?|sandwich(?:es)?|breasts?|legs?|pardons?|day|trot|hunt(?:ing|ers?)?|season|vultures?|recipes?|prices)|(?:cold|wild|roast|pardoned|pardons? (?:the|a)|national) turkeys?)(?![\p{L}])/giu;
const maskGeo = (text: string): string =>
  text.replace(GEO_NAMES, (m) => ' '.repeat(m.length)).replace(NOT_PLACES, (m) => ' '.repeat(m.length));

// Demonyms ("Chinese", "Indian"), to tell nationality from place (attribution.ts).
const DEMONYMS = new Set<string>(['saudi', 'emirati', 'palestinians', 'americans', 'british', 'nigerien', 'congolese', 'sudanese']);
for (const c of countries) for (const d of [c.demonyms?.eng?.m, c.demonyms?.eng?.f]) if (d) DEMONYMS.add(d.toLowerCase());
/** True when the matched text is a nationality word, not a country, capital or alias. */
export const isDemonym = (matched: string): boolean => DEMONYMS.has(matched.toLowerCase());

/** Every country mention with where it starts in the text (earliest per country). */
export function tagMentions(text: string): { iso3: string; index: number; length: number }[] {
  const hits = new Map<string, { index: number; length: number }>();
  const masked = maskGeo(text);
  for (const m of MATCHERS) {
    const r = m.find(masked);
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
  const lens = new Map<string, number>();
  const masked = maskGeo(text);
  for (const m of MATCHERS) {
    const r = m.find(masked);
    if (r) {
      const prev = hits.get(m.iso3);
      if (prev == null || r.index < prev) {
        hits.set(m.iso3, r.index);
        lens.set(m.iso3, r[0].length);
      }
    }
  }
  const idx = new Map([...hits].map(([k, v]) => [k, { index: v, length: lens.get(k) ?? 0 }]));
  dropShadowed(idx);
  for (const k of [...hits.keys()]) if (!idx.has(k)) hits.delete(k);
  // Earliest mention first: the lead country of a story is usually named first.
  return [...hits.entries()]
    .sort((a, b) => a[1] - b[1])
    .map(([iso]) => iso)
    .slice(0, 4);
}
