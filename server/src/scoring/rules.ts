// Rule-based event classifier (threat score design, phase 1).
//
// A headline is put in one channel with a severity 0–3 by fixed, inspectable
// rules — no model sets a number. Conflict needs an action *and* a weapon or
// armed actor together (not a lone word like "war"); negations and
// hypotheticals ("denies attack", "could strike") count as information only.
// A country or nationality next to a military verb ("Russian strikes", "Russia
// struck cargo ships") counts as the armed actor, except in political or trade
// phrasing ("strikes a deal", "attacks critics").
// When DeepSeek has extracted facts for the story (what kind of event, deaths,
// whether it is hypothetical) the same rules map those facts to channel and
// severity instead of the keywords; the keyword safeguards (history, sport,
// denials, forecasts, hazard funding news) still apply to its headline.

export type Channel = 'conflict' | 'unrest' | 'hazard' | 'deescalation' | 'info';
export const CHANNELS: Channel[] = ['conflict', 'unrest', 'hazard', 'deescalation', 'info'];

export interface Classification {
  channel: Channel;
  severity: 0 | 1 | 2 | 3;
  /** Which rule decided it, for the evidence trail. */
  rule: string;
}

/** Facts DeepSeek extracts from a story; rules turn these into channel + severity. */
export interface Facts {
  kind: 'attack' | 'battle' | 'terror' | 'protest' | 'riot' | 'coup' | 'disaster' | 'accident' | 'outbreak' | 'ceasefire' | 'political' | 'other';
  deaths: number | null;
  hypothetical: boolean;
  denied: boolean;
  /** ISO3 codes of where it happened / who was targeted (not the dateline). */
  where: string[];
}

import { tagCountries } from '../world/geotag';

const words = (list: string[]) =>
  new RegExp(`(?<![\\p{L}])(?:${list.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?![\\p{L}])`, 'iu');
const stems = (list: string[]) =>
  new RegExp(`(?<![\\p{L}])(?:${list.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'iu');

// Phrases that look violent but are not ("price war", "heart attack").
const NOT_VIOLENT = words([
  'price war', 'trade war', 'tariff war', 'war of words', 'culture war', 'culture wars', 'bidding war',
  'talent war', 'console war', 'star wars', 'war chest', 'heart attack', 'panic attack', 'attack on inflation',
  'shark attack', 'cyberattack', 'cyber attack', 'cyber-attack', 'ransomware attack', 'hunger strike',
  'lightning strike', 'strike a deal', 'strikes a deal', 'struck a deal', 'strike deal', 'kill switch',
  'killer app', 'box office', 'shot at the title', 'fired up', 'bombshell', 'photo bomb', 'think tank', 'think tanks',
  'market forces', 'salvation army', 'gas tank', 'fuel tank', 'water tank', 'septic tank', 'fish tank', 'tank top',
  'shark tank', 'private jet', 'private jets', 'jet lag', 'jet stream', 'jet ski', 'rocket science', 'rocket scientist',
]);

// Negation / hypothetical / threat-only framing → information, not an event.
const HYPOTHETICAL = stems([
  'could ', 'may ', 'might ', 'would ', 'will ', "'ll ", 'warns', 'warned', 'threatens', 'threatened to', 'threaten to', 'warns of', 'warned of',
  'warning of', 'plans to', 'planning to', 'vows to', 'vowed to', 'considering', 'fears of', 'fear of',
  'risk of', 'prepares to', 'preparing to', 'ready to', 'if ', 'unless ', 'weighs ', 'weighing ', 'mulls ', 'considers ',
  'urges vigilance', 'urged vigilance', 'urge vigilance', 'calls for vigilance', 'forecast', 'expected to', 'likely to',
]);
// Not a current event: history, anniversaries, fiction, culture.
// Explicitly entertainment or history: always information.
const NOT_EVENT = stems([
  'anniversary', 'commemorat', 'memorial', 'mourns', 'remembers', 'remembered', 'remembering', 'remembrance',
  'retrospective', 'looking back', 'look back', 'years ago', 'years after', 'years since', 'history:',
  'decades after', 'history of', 'in history', 'sci-fi', 'episode', 'trailer',
  'netflix', 'tv series', 'tv show', 'drama series', 'web series', 'anime series', 'new series', 'docuseries', 'miniseries',
  'series finale', 'series premiere', 'season finale', 'season premiere', 'new season', 'box office',
  'anime', 'video game', 'documentary', 'podcast', 'opinion:', 'review:', 'quiz', 'crossword',
]);
// Culture words that also appear in real attack news ("missile hits museum",
// "a series of strikes"): whole words only, and no veto with a strong conflict signal.
const NOT_EVENT_SOFT = words([
  'movie', 'movies', 'film', 'films', 'filmmaker', 'novel', 'novels', 'book', 'books', 'museum', 'exhibition',
]);
// Sport and entertainment fixtures: "raid", "bombed", "shot" are figurative here.
const SPORT = stems([
  'premier league', 'champions league', 'europa league', 'la liga', 'serie a', 'bundesliga', 'ligue 1', 'nfl', 'nba',
  'nhl', 'mlb', 'ufc', 'formula 1', 'formula one', 'grand prix', 'world cup', 'super bowl', 'playoff', 'report card',
  'transfer window', 'striker', 'midfielder', 'quarterback', 'touchdown', 'innings', 'wicket', 'fixture',
  'man united', 'man utd', 'manchester united', 'manchester city', 'tottenham hotspur', 'arsenal fc', 'chelsea fc',
  'liverpool fc', 'real madrid', 'barcelona fc', 'fc barcelona', 'bayern munich', 'juventus', 'psg', 'betting odds', 'sportsbook',
  'betting', 'esports', 'who starred',
]);
// Team nicknames that are not also weapons or armed groups (no Jets, Rockets,
// Raiders, Patriots, Rangers…), plus score and stat phrasing: any of these
// makes "shoot", "blast", "rockets" figurative.
const SPORT_TEAM = words([
  'mavericks', 'lakers', 'celtics', 'knicks', 'cavaliers', 'pistons', 'pacers', 'bucks', 'hornets', 'raptors', '76ers', 'sixers',
  'nuggets', 'timberwolves', 'trail blazers', 'clippers', 'grizzlies', 'pelicans', 'packers', 'steelers', 'ravens', 'bengals',
  'colts', 'jaguars', 'chargers', 'broncos', 'seahawks', '49ers', 'buccaneers', 'maple leafs', 'canadiens', 'bruins',
  'blackhawks', 'red wings', 'oilers', 'canucks', 'yankees', 'red sox', 'dodgers', 'astros',
]);
const SPORT_STAT =
  /(?<![\p{L}])(?:shoots?|shot|shooting)\s+\d+(?:\.\d+)?\s*(?:%|percent)|(?<![\p{L}])(?:beat|beats|edge|edges|rout|routs|outlast|outlasts|top|tops)\s+(?:the\s+)?\p{Lu}\p{L}+s(?![\p{L}])\s*(?:,|$|in|for|to|at|\d)|\d{1,3}\s*[-–]\s*\d{1,3}\s+(?:win|victory|loss|defeat|rout|thriller)|(?<![\p{L}])(?:vs\.?|v\.)\s+\p{Lu}/u;
const isSport = (t: string) => SPORT.test(t) || SPORT_TEAM.test(t) || SPORT_STAT.test(t);
// Money and preparedness news about a hazard, not the hazard happening.
const HAZARD_POLICY = stems([
  'funding', 'funds for', 'fund ', 'grant ', 'grants ', 'insurance', 'investment', 'investor', 'appeal for', 'donat', 'pledge', 'vaccine',
  'vaccination', 'preparedness', 'financing', 'bond', 'research', 'study finds', 'report finds', 'awareness',
]);
const DENIED = stems(['denies', 'denied', 'deny ', 'rejects claim', 'rejected claim', 'no evidence', 'false claim', 'fake ', 'hoax', 'debunk']);

const ACTION = stems([
  'attack', 'strike', 'struck', 'shell', 'bomb', 'clash', 'fights', 'fighting', 'fought', 'kill', 'intercept', 'raid', 'invade', 'invasion',
  'offensive', 'ambush', 'shot ', 'shoot', 'fired on', 'fire on', 'opened fire', 'hit ', 'hits ', 'target',
  'destroy', 'captur', 'seize', 'advance', 'assault', 'massacre', 'executed', 'behead',
]);
// "fight" as a whole word ("Army and rebels fight."), never "fighter jets".
const ACTION_RE = new RegExp(`${ACTION.source}|(?<![\\p{L}])fight(?![\\p{L}])`, 'iu');
// Rocket, jet and tank are whole words only ("rocketed", "tanked" are market
// moves); their non-military senses (think tank, gas tank) are scrubbed via NOT_VIOLENT.
const ARMED_WORDS = words(['rocket', 'rockets', 'jet', 'jets', 'tank', 'tanks']);
const ARMED_STEMS = stems([
  'missile', 'drone', 'artillery', 'airstrike', 'air strike', 'air raid', 'warplane', 'fighter jet',
  'mortar', 'troops', 'army', 'soldier', 'forces', 'military', 'militia', 'militant',
  'rebel', 'insurgent', 'gunmen', 'gunman', 'jihadist', 'paramilitar', 'hamas', 'hezbollah', 'houthi',
  'idf', 'rsf', 'taliban', 'isis', 'islamic state', 'al-shabaab', 'al shabaab', 'boko haram', 'wagner',
  'navy', 'warship', 'sniper', 'grenade', 'explosive', 'ied', 'car bomb', 'shelling', 'bombard', 'cartel',
  'gang', 'armed', 'battlefield', 'frontline', 'front line', 'air defense', 'air defence',
]);
const ARMED = { test: (s: string): boolean => ARMED_STEMS.test(s) || ARMED_WORDS.test(s) };
// Military verbs that make a named country the armed actor.
const MILITARY_VERB = words([
  'strike', 'strikes', 'struck', 'shelled', 'shelling', 'bombed', 'bombing', 'bombs', 'invade', 'invades',
  'invaded', 'invasion', 'raid', 'raids', 'offensive', 'attacks', 'attacked', 'airstrikes', 'shot down',
  'sinks warship', 'hits back',
]);
const POLITICAL = stems([
  'criticis', 'criticiz', 'slam', 'lash', 'verbal', 'rhetoric', 'tariff', 'trade', 'deal', 'record', 'election',
  'vote', 'poll', 'market', 'stock', 'oil price', 'economy', 'budget', 'press', 'media', 'opposition', 'critics',
  'rival', 'campaign', 'court', 'ruling', 'lawsuit', 'workers', 'union', 'cyber', 'hacker', 'ransomware',
  'memo',
]);
// Unambiguous on their own.
const CONFLICT_STRONG = stems([
  'airstrike', 'air strike', 'air raid', 'shelling', 'bombardment', 'massacre', 'suicide bomb', 'car bomb',
  'terror attack', 'terrorist attack', 'mass shooting', 'gunmen kill', 'beheaded', 'drone strike',
  'missile strike', 'rocket attack', 'killed in fighting', 'killed in clashes', 'ground offensive',
]);

const UNREST = stems([
  'protest', 'demonstrators', 'anti-government demonstration', 'mass demonstration', 'riot', 'unrest', 'tear gas', 'teargas', 'curfew',
  'crackdown on protest', 'crackdown on demonstrat', 'crackdown on dissent', 'crackdown on opposition', 'violent crackdown', 'deadly crackdown',
  'general strike', 'strike action', 'workers strike', 'uprising', 'martial law', 'state of emergency',
  'clashes with police', 'police clash', 'water cannon', 'mass arrest', 'storm parliament', 'stormed parliament',
]);
// Whole words: "coup" must not match "couple" or "coupon".
const COUP = words(['coup', 'coups', 'coup attempt', "coup d'état", 'coup d’état', 'junta seizes', 'junta seized', 'ousted president', 'martial law']);
// An accident at an explosives/munitions works reads like an attack ("explosive",
// "killed") but has no armed actor.
const INDUSTRIAL = /(?:explosives?|munitions?|ammunition|fireworks?|chemical|gas)\s+(?:factory|plant|depot|warehouse|works)|(?:factory|plant|depot|warehouse|refinery|mine|pipeline)\s+(?:blast|explosion|fire)/i;
const ATTACK_WORDS = /attack|strike|drone|missile|sabotage|bomb(?:ed|ing)|shell(?:ed|ing)/i;

const HAZARD = stems([
  'earthquake', 'quake', 'tremor', 'aftershock', 'tsunami', 'flood', 'landslide', 'mudslide', 'cyclone',
  'hurricane', 'typhoon', 'tropical storm', 'storm surge', 'tornado', 'wildfire', 'bushfire', 'forest fire',
  'volcan', 'eruption', 'erupts', 'drought', 'heatwave', 'heat wave', 'famine', 'blizzard', 'avalanche',
  'epidemic', 'outbreak', 'cholera', 'ebola', 'mpox', 'dengue', 'pandemic', 'measles', 'explosion',
  'building collapse', 'bridge collapse', 'mine collapse', 'roof collapse', 'collapsed building', 'derail',
  'train crash', 'plane crash', 'air crash', 'capsize', 'ferry sank', 'boat sank', 'ship sank', 'vessel sank',
  'shipwreck', 'gas leak', 'chemical leak', 'dam burst', 'stampede', 'mine accident', 'fire kills',
  'fire killed', 'deadly fire', 'building fire', 'factory fire',
]);
// Natural hazards also "strike" and "hit": never read as an armed attack.
const NATURAL = stems(['earthquake', 'quake', 'tremor', 'tsunami', 'cyclone', 'hurricane', 'typhoon', 'storm', 'tornado', 'flood', 'wildfire', 'bushfire', 'volcan', 'eruption', 'drought', 'heatwave', 'heat wave', 'landslide', 'avalanche', 'blizzard', 'lightning']);
// "Blast" is often figurative ("blasts critics"): only physical with context.
const BLAST = words(['blast', 'blasts']);
const BLAST_CONTEXT = words([
  'deadly', 'killed', 'dead', 'injured', 'injures', 'injuring', 'injuries', 'wounded', 'factory', 'plant',
  'mine', 'gas', 'fire', 'explosion', 'explosive', 'explosives', 'depot', 'warehouse', 'port', 'refinery', 'pipeline',
]);
// "Senator blasts gas prices", "Minister blasts critics": criticism, not an explosion.
const BLAST_FIGURATIVE =
  /(?<![\p{L}])(?:senator|minister|president|premier|chancellor|pm|mp|lawmakers?|governor|mayor|leader|critics?|ceo|chief|boss|coach|manager|union|party|opposition|officials?|judge|court|activists?|group|report|watchdog|regulator|spokes(?:man|woman|person))\s+blasts?\s|(?<![\p{L}])blasts?\s+(?:the\s+)?(?:critics|rivals?|prices|plan|plans|policy|policies|decision|government|media|report|ruling|bill|move|proposal|handling|response|comments|remarks|claims|administration|opponents?)(?![\p{L}])/iu;
const DEESCALATION = stems([
  'ceasefire', 'cease-fire', 'truce', 'peace talks', 'peace deal', 'peace agreement', 'armistice',
  'withdraw troops', 'troop withdrawal', 'withdraws troops', 'prisoner swap', 'prisoner exchange',
  'hostages released', 'hostages freed', 'de-escalat', 'deescalat',
]);
const CEASEFIRE_BROKEN = stems(['ceasefire violation', 'violates ceasefire', 'violated ceasefire', 'breaks ceasefire', 'ceasefire collapse', 'truce collapse']);

// Heavy weapons, or a military campaign of strikes ("army launches strikes"): severity 2 without a toll.
const HEAVY_WEAPON = stems([
  'missile', 'airstrike', 'air strike', 'air raid', 'artillery', 'shelling', 'bombard', 'warplane', 'drone strike', 'ballistic',
  'launches strike', 'launched strike', 'launch strike', 'carries out strike', 'carried out strike', 'wave of strikes',
]);
const MASS_CASUALTY = /massacre|mass shooting|suicide bomb/i;
const MAJOR_HAZARD = stems(['magnitude 7', 'magnitude 8', 'powerful earthquake', 'major earthquake', 'category 4', 'category 5', 'super typhoon', 'catastrophic', 'state of emergency']);

// A coup that did not happen, or is only alleged or on trial, is not a coup.
const COUP_NOT_DONE = stems([
  'foil', 'thwart', 'failed', 'fails', 'alleged', 'plot', 'accused', 'accuses', 'suspect', 'trial', 'court', 'arrest',
  'detain', 'charged', 'sentenc', 'convict', 'jailed', 'prison', 'rumour', 'rumor', 'averted', 'prevented', 'crushed',
]);

// A toll for a period or a whole war ("271 fighters in 1,057 strikes", "over
// 680 in past 6 months", "has killed 60,000 since 2021", "6,400 deaths so far")
// is not one incident's toll: that clause gives no deaths.
const CUMULATIVE = new RegExp(
  '(?<![\\p{L}])(?:since|so far|to date|this year|last year|in total|total|totals|cumulative|overall|all told|' +
    '(?:in|over|during|for) (?:the )?(?:past|last|previous) (?:\\d+ |[a-z]+ )?(?:days?|weeks?|months?|years?|decades?)|' +
    'in \\d+ (?:strikes|attacks|raids|operations|airstrikes|days|weeks|months|years))(?![\\p{L}])',
  'iu',
);
// Epidemic tolls are running totals: at most severity 2.
const DISEASE = stems(['epidemic', 'outbreak', 'cholera', 'ebola', 'mpox', 'dengue', 'pandemic', 'measles', 'malaria', 'virus']);

const NUMBER_WORDS: Record<string, number> = {
  two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, dozen: 12, dozens: 24, scores: 40,
  hundred: 100, hundreds: 200, thousand: 1000, thousands: 2000,
};

/** Deaths stated in a headline ("kills 12", "death toll rises to 40", "dozens dead"), or null. */
export function deathsIn(text: string): number | null {
  const n = (s: string) => (/^\d+$/.test(s) ? Number(s) : NUMBER_WORDS[s] ?? NaN);
  const pats = [
    // "could kill thousands", "threatens to kill": a modal before the verb is no toll.
    /(?<!(?:could|may|might|would|will|'ll|can|to|would not|could not)\s+)(?:kill(?:s|ed|ing)?)\s+(?:at least\s+|over\s+|more than\s+|nearly\s+|about\s+)?(\d+|[a-z]+)\s*(?:people|civilians|dead|soldiers|children|others)?/,
    // "leave(s)/left N" is a toll only with a death word ("leave 30 dead"), not "homeless", "injured", "displaced".
    /(?:leaves?|left)\s+(?:at least\s+|over\s+|more than\s+|nearly\s+|about\s+)?(\d+|[a-z]+)\s+(?:(?:people|civilians|soldiers|children|others)\s+)?(?:dead|killed)(?![\p{L}])/u,
    /(?:death toll|toll)\s+(?:rises|climbs|jumps|reaches|hits|passes|tops)?\s*(?:to\s+)?(?:at least\s+)?(\d+|[a-z]+)/,
    /(\d+|[a-z]+)\s+(?:people\s+|civilians\s+|soldiers\s+|children\s+)?(?:killed|dead|die|died|deaths|bodies)/,
  ];
  let best: number | null = null;
  let cumulative = false;
  // Clause by clause: "Strike kills 30, bringing the total since October to 4,000" keeps 30.
  const clauses = text.toLowerCase().replace(/,(\d{3})/g, '$1').split(/[,;:|–—]|\s-\s/);
  for (const t of clauses) {
    if (CUMULATIVE.test(t)) {
      cumulative ||= pats.some((re) => re.test(t)) || /(?<![\p{L}])(?:killed|dead|deaths)(?![\p{L}])/iu.test(t);
      continue;
    }
    for (const re of pats) {
      const m = re.exec(t);
      if (!m) continue;
      const v = n(m[1]);
      if (Number.isFinite(v) && v > 0 && v < 1_000_000) best = Math.max(best ?? 0, v);
    }
    if (best == null && /(?<![\p{L}])(?:killed|dead|deadly|fatal)(?![\p{L}])/iu.test(t)) best = 1;
  }
  // Only a running total stated: no incident toll (null), not "1".
  if (cumulative && best === 1) return null;
  return best;
}

/** True when the headline states a toll only as a period or war total ("since 2021", "so far"). */
export const cumulativeToll = (text: string): boolean =>
  text.toLowerCase().replace(/,(\d{3})/g, '$1').split(/[,;:|–—]|\s-\s/).some((t) => CUMULATIVE.test(t));

const sevFromDeaths = (d: number | null, base: 0 | 1 | 2 | 3): 0 | 1 | 2 | 3 => {
  if (d == null) return base;
  if (d >= 100) return 3;
  if (d >= 10) return Math.max(base, 2) as 2 | 3;
  return base;
};
// Epidemic tolls are running totals, never a single incident's severity 3.
const capDisease = (text: string, sev: 0 | 1 | 2 | 3): 0 | 1 | 2 | 3 => (DISEASE.test(text) ? (Math.min(sev, 2) as 0 | 1 | 2) : sev);
const isCoupNotDone = (text: string) => COUP_NOT_DONE.test(text);

const info = (rule: string): Classification => ({ channel: 'info', severity: 0, rule });

/** An unmistakable attack: a strong conflict phrase, or heavy weapons with an attack verb. */
function strongConflict(text: string): boolean {
  const s = text.replace(NOT_VIOLENT, ' ');
  return CONFLICT_STRONG.test(s) || (HEAVY_WEAPON.test(s) && ACTION_RE.test(s));
}

/**
 * Keyword safeguards shared by the headline rules and extracted facts: the
 * story is information only when it is history or culture, sport, a denial,
 * a forecast or threat, or money/preparedness news about a hazard. `channel`
 * is what the story would otherwise count as; `deaths` a toll already known.
 * Null when no safeguard applies.
 */
export function vetoOf(text: string, channel: Channel, deaths: number | null = null): Classification | null {
  const t = text.replace(/\s+/g, ' ');
  if (NOT_EVENT.test(t)) return info('not-current-event');
  if (NOT_EVENT_SOFT.test(t) && !strongConflict(t)) return info('not-current-event');
  if (isSport(t)) return info('sport');
  if (channel === 'info' || channel === 'deescalation') return null;
  const scrubbed = t.replace(NOT_VIOLENT, ' ');
  const d = deaths ?? deathsIn(scrubbed);
  if ((channel === 'conflict' || COUP.test(scrubbed)) && DENIED.test(scrubbed)) return info(`${channel}-denied`);
  if (HYPOTHETICAL.test(scrubbed) && d == null) return info(channel === 'hazard' ? 'hazard-forecast' : `${channel}-hypothetical`);
  if (channel === 'hazard' && HAZARD_POLICY.test(scrubbed) && d == null) return info('hazard-policy');
  return null;
}

/** Channel and severity for a headline, by keyword rules. */
export function classifyText(text: string): Classification {
  const t = text.replace(/\s+/g, ' ');
  const early = vetoOf(t, 'info'); // history, culture, sport
  if (early) return early;
  const scrubbed = t.replace(NOT_VIOLENT, ' ');
  const deaths = deathsIn(scrubbed);

  const deesc = DEESCALATION.test(scrubbed) && !CEASEFIRE_BROKEN.test(scrubbed);
  const countryActor =
    MILITARY_VERB.test(scrubbed) && !POLITICAL.test(scrubbed) && !NATURAL.test(scrubbed) && tagCountries(scrubbed).length > 0;
  // A natural disaster "strikes" and is filmed by drones; it is not an attack.
  const natural = NATURAL.test(scrubbed) && !CONFLICT_STRONG.test(scrubbed);
  const conflictMatch =
    CONFLICT_STRONG.test(scrubbed) ||
    (!natural && ACTION_RE.test(scrubbed) && ARMED.test(scrubbed)) ||
    countryActor ||
    CEASEFIRE_BROKEN.test(scrubbed);
  const hazardMatch =
    HAZARD.test(scrubbed) || (BLAST.test(scrubbed) && BLAST_CONTEXT.test(scrubbed) && !BLAST_FIGURATIVE.test(scrubbed));
  const unrestMatch = UNREST.test(scrubbed) || COUP.test(scrubbed);

  // A coup is unrest at the top severity even though it reads like an attack;
  // a foiled, alleged or prosecuted one is a minor unrest story.
  if (COUP.test(scrubbed) && !DENIED.test(scrubbed) && !HYPOTHETICAL.test(scrubbed)) {
    if (isCoupNotDone(scrubbed)) return { channel: 'unrest', severity: 1, rule: 'unrest-coup-not-done' };
    return { channel: 'unrest', severity: 3, rule: 'unrest-coup' };
  }
  if (conflictMatch) {
    if (DENIED.test(scrubbed)) return { channel: 'info', severity: 0, rule: 'conflict-denied' };
    if (HYPOTHETICAL.test(scrubbed) && deaths == null) return { channel: 'info', severity: 0, rule: 'conflict-hypothetical' };
    // An explosion with no armed actor is an accident (hazard), not an attack.
    const industrial = INDUSTRIAL.test(scrubbed) && !ATTACK_WORDS.test(scrubbed);
    if (hazardMatch && (industrial || !ARMED.test(scrubbed)) && !CONFLICT_STRONG.test(scrubbed) && !countryActor) {
      return { channel: 'hazard', severity: capDisease(scrubbed, sevFromDeaths(deaths, 1)), rule: 'hazard-accident' };
    }
    let sev: 0 | 1 | 2 | 3 = HEAVY_WEAPON.test(scrubbed) || deaths != null ? 2 : 1;
    if (MASS_CASUALTY.test(scrubbed)) sev = 3;
    return { channel: 'conflict', severity: sevFromDeaths(deaths, sev), rule: 'conflict-action+actor' };
  }
  if (deesc) return { channel: 'deescalation', severity: 1, rule: 'deescalation' };
  if (unrestMatch) {
    if (HYPOTHETICAL.test(scrubbed) && deaths == null) return { channel: 'info', severity: 0, rule: 'unrest-hypothetical' };
    const coup = COUP.test(scrubbed) && !isCoupNotDone(scrubbed);
    const sev: 0 | 1 | 2 | 3 = coup ? 3 : deaths != null ? 2 : 1;
    return { channel: 'unrest', severity: sevFromDeaths(deaths, sev), rule: coup ? 'unrest-coup' : 'unrest' };
  }
  if (hazardMatch) {
    if (HYPOTHETICAL.test(scrubbed) && deaths == null) return { channel: 'info', severity: 0, rule: 'hazard-forecast' };
    if (HAZARD_POLICY.test(scrubbed) && deaths == null) return { channel: 'info', severity: 0, rule: 'hazard-policy' };
    const sev: 0 | 1 | 2 | 3 = MAJOR_HAZARD.test(scrubbed) ? 2 : 1;
    return { channel: 'hazard', severity: capDisease(scrubbed, sevFromDeaths(deaths, sev)), rule: 'hazard' };
  }
  return { channel: 'info', severity: 0, rule: 'info' };
}

/**
 * Channel and severity from extracted facts — same thresholds as the keyword
 * rules. With the headline, the keyword safeguards (vetoOf) still apply, a
 * running total is not a toll, and without an extracted toll the headline's
 * own toll and weapon words set the severity as classifyText would.
 */
export function classifyFacts(f: Facts, title = ''): Classification {
  if (f.denied) return info('facts-denied');
  if (f.hypothetical && !f.deaths) return info('facts-hypothetical');
  const t = title.replace(/\s+/g, ' ').replace(NOT_VIOLENT, ' ');
  // DeepSeek reads "6,400 deaths so far" as 6,400: a period total is no incident toll.
  const extracted = f.deaths && f.deaths > 0 && !(t && cumulativeToll(t)) ? f.deaths : null;
  const d = extracted ?? (t ? deathsIn(t) : null);
  let c: Classification;
  switch (f.kind) {
    case 'attack':
    case 'battle':
    case 'terror': {
      let sev: 0 | 1 | 2 | 3 = d != null || HEAVY_WEAPON.test(t) ? 2 : 1;
      if (MASS_CASUALTY.test(t)) sev = 3;
      c = { channel: 'conflict', severity: sevFromDeaths(d, sev), rule: `facts-${f.kind}` };
      break;
    }
    case 'coup':
      c = t && isCoupNotDone(t)
        ? { channel: 'unrest', severity: 1, rule: 'facts-coup-not-done' }
        : { channel: 'unrest', severity: 3, rule: 'facts-coup' };
      break;
    case 'riot':
    case 'protest':
      c = { channel: 'unrest', severity: sevFromDeaths(d, d ? 2 : 1), rule: `facts-${f.kind}` };
      break;
    case 'disaster':
    case 'accident':
    case 'outbreak':
      c = { channel: 'hazard', severity: capDisease(f.kind === 'outbreak' ? 'outbreak' : t, sevFromDeaths(d, 1)), rule: `facts-${f.kind}` };
      break;
    case 'ceasefire':
      c = { channel: 'deescalation', severity: 1, rule: 'facts-ceasefire' };
      break;
    default:
      return info(`facts-${f.kind}`);
  }
  const veto = t ? vetoOf(t, c.channel, extracted) : null;
  return veto ? { ...veto, rule: `facts-${veto.rule}` } : c;
}
