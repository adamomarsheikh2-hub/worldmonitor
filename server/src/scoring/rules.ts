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
// severity instead of the keywords.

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
  'market forces', 'salvation army',
]);

// Negation / hypothetical / threat-only framing → information, not an event.
const HYPOTHETICAL = stems([
  'could ', 'may ', 'might ', 'would ', 'will ', "'ll ", 'warns', 'warned', 'threatens', 'threatened to', 'threaten to', 'warns of', 'warned of',
  'warning of', 'plans to', 'planning to', 'vows to', 'vowed to', 'considering', 'fears of', 'fear of',
  'risk of', 'prepares to', 'preparing to', 'ready to', 'if ', 'unless ', 'weighs ', 'weighing ', 'mulls ', 'considers ',
]);
// Not a current event: history, anniversaries, fiction, culture.
const NOT_EVENT = stems([
  'anniversary', 'commemorat', 'memorial', 'mourns', 'remembers', 'remembrance', 'years after', 'years since',
  'decades after', 'history of', 'in history', 'movie', 'film', 'sci-fi', 'series', 'season ', 'episode', 'trailer',
  'netflix', 'novel', 'book', 'anime', 'video game', 'museum', 'exhibition', 'documentary', 'podcast', 'opinion:',
  'review:', 'quiz', 'crossword',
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
const ARMED = stems([
  'missile', 'rocket', 'drone', 'artillery', 'airstrike', 'air strike', 'air raid', 'warplane', 'fighter jet',
  'jets', 'tank ', 'tanks', 'mortar', 'troops', 'army', 'soldier', 'forces', 'military', 'militia', 'militant',
  'rebel', 'insurgent', 'gunmen', 'gunman', 'jihadist', 'paramilitar', 'hamas', 'hezbollah', 'houthi',
  'idf', 'rsf', 'taliban', 'isis', 'islamic state', 'al-shabaab', 'al shabaab', 'boko haram', 'wagner',
  'navy', 'warship', 'sniper', 'grenade', 'explosive', 'ied', 'car bomb', 'shelling', 'bombard', 'cartel',
  'gang', 'armed', 'battlefield', 'frontline', 'front line', 'air defense', 'air defence',
]);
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
const BLAST_CONTEXT = stems(['deadly', 'killed', 'dead', 'injur', 'factory', 'plant', 'mine', 'gas', 'fire', 'explosi', 'depot', 'warehouse', 'port']);
const DEESCALATION = stems([
  'ceasefire', 'cease-fire', 'truce', 'peace talks', 'peace deal', 'peace agreement', 'armistice',
  'withdraw troops', 'troop withdrawal', 'withdraws troops', 'prisoner swap', 'prisoner exchange',
  'hostages released', 'hostages freed', 'de-escalat', 'deescalat',
]);
const CEASEFIRE_BROKEN = stems(['ceasefire violation', 'violates ceasefire', 'violated ceasefire', 'breaks ceasefire', 'ceasefire collapse', 'truce collapse']);

const HEAVY_WEAPON = stems(['missile', 'airstrike', 'air strike', 'air raid', 'artillery', 'shelling', 'bombard', 'warplane', 'drone strike', 'ballistic']);
const MAJOR_HAZARD = stems(['magnitude 7', 'magnitude 8', 'powerful earthquake', 'major earthquake', 'category 4', 'category 5', 'super typhoon', 'catastrophic', 'state of emergency']);

const NUMBER_WORDS: Record<string, number> = {
  two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, dozen: 12, dozens: 24, scores: 40,
  hundred: 100, hundreds: 200, thousand: 1000, thousands: 2000,
};

/** Deaths stated in a headline ("kills 12", "death toll rises to 40", "dozens dead"), or null. */
export function deathsIn(text: string): number | null {
  const t = text.toLowerCase().replace(/,(\d{3})/g, '$1');
  const n = (s: string) => (/^\d+$/.test(s) ? Number(s) : NUMBER_WORDS[s] ?? NaN);
  const pats = [
    /(?:kill(?:s|ed|ing)?|leaves?|left)\s+(?:at least\s+|over\s+|more than\s+|nearly\s+|about\s+)?(\d+|[a-z]+)\s*(?:people|civilians|dead|soldiers|children|others)?/,
    /(?:death toll|toll)\s+(?:rises|climbs|jumps|reaches|hits|passes|tops)?\s*(?:to\s+)?(?:at least\s+)?(\d+|[a-z]+)/,
    /(\d+|[a-z]+)\s+(?:people\s+|civilians\s+|soldiers\s+|children\s+)?(?:killed|dead|die|died|deaths|bodies)/,
  ];
  let best: number | null = null;
  for (const re of pats) {
    const m = re.exec(t);
    if (!m) continue;
    const v = n(m[1]);
    if (Number.isFinite(v) && v > 0 && v < 1_000_000) best = Math.max(best ?? 0, v);
  }
  if (best == null && /(?<![\p{L}])(?:killed|dead|deadly|fatal)(?![\p{L}])/iu.test(t)) best = 1;
  return best;
}

const sevFromDeaths = (d: number | null, base: 0 | 1 | 2 | 3): 0 | 1 | 2 | 3 => {
  if (d == null) return base;
  if (d >= 100) return 3;
  if (d >= 10) return Math.max(base, 2) as 2 | 3;
  return base;
};

/** Channel and severity for a headline, by keyword rules. */
export function classifyText(text: string): Classification {
  const t = text.replace(/\s+/g, ' ');
  if (NOT_EVENT.test(t)) return { channel: 'info', severity: 0, rule: 'not-current-event' };
  if (SPORT.test(t)) return { channel: 'info', severity: 0, rule: 'sport' };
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
  const hazardMatch = HAZARD.test(scrubbed) || (BLAST.test(scrubbed) && BLAST_CONTEXT.test(scrubbed));
  const unrestMatch = UNREST.test(scrubbed) || COUP.test(scrubbed);

  // A coup is unrest at the top severity even though it reads like an attack.
  if (COUP.test(scrubbed) && !DENIED.test(scrubbed) && !HYPOTHETICAL.test(scrubbed)) {
    return { channel: 'unrest', severity: 3, rule: 'unrest-coup' };
  }
  if (conflictMatch) {
    if (DENIED.test(scrubbed)) return { channel: 'info', severity: 0, rule: 'conflict-denied' };
    if (HYPOTHETICAL.test(scrubbed) && deaths == null) return { channel: 'info', severity: 0, rule: 'conflict-hypothetical' };
    // An explosion with no armed actor is an accident (hazard), not an attack.
    const industrial = INDUSTRIAL.test(scrubbed) && !ATTACK_WORDS.test(scrubbed);
    if (hazardMatch && (industrial || !ARMED.test(scrubbed)) && !CONFLICT_STRONG.test(scrubbed) && !countryActor) {
      return { channel: 'hazard', severity: sevFromDeaths(deaths, 1), rule: 'hazard-accident' };
    }
    let sev: 0 | 1 | 2 | 3 = HEAVY_WEAPON.test(scrubbed) || deaths != null ? 2 : 1;
    if (/massacre|mass shooting|suicide bomb/i.test(scrubbed)) sev = 3;
    return { channel: 'conflict', severity: sevFromDeaths(deaths, sev), rule: 'conflict-action+actor' };
  }
  if (deesc) return { channel: 'deescalation', severity: 1, rule: 'deescalation' };
  if (unrestMatch) {
    if (HYPOTHETICAL.test(scrubbed) && deaths == null) return { channel: 'info', severity: 0, rule: 'unrest-hypothetical' };
    const sev: 0 | 1 | 2 | 3 = COUP.test(scrubbed) ? 3 : deaths != null ? 2 : 1;
    return { channel: 'unrest', severity: sevFromDeaths(deaths, sev), rule: COUP.test(scrubbed) ? 'unrest-coup' : 'unrest' };
  }
  if (hazardMatch) {
    if (HYPOTHETICAL.test(scrubbed) && deaths == null) return { channel: 'info', severity: 0, rule: 'hazard-forecast' };
    if (HAZARD_POLICY.test(scrubbed) && deaths == null) return { channel: 'info', severity: 0, rule: 'hazard-policy' };
    const sev: 0 | 1 | 2 | 3 = MAJOR_HAZARD.test(scrubbed) ? 2 : 1;
    return { channel: 'hazard', severity: sevFromDeaths(deaths, sev), rule: 'hazard' };
  }
  return { channel: 'info', severity: 0, rule: 'info' };
}

/** Channel and severity from extracted facts — same thresholds as the keyword rules. */
export function classifyFacts(f: Facts): Classification {
  if (f.denied) return { channel: 'info', severity: 0, rule: 'facts-denied' };
  if (f.hypothetical && !f.deaths) return { channel: 'info', severity: 0, rule: 'facts-hypothetical' };
  const d = f.deaths && f.deaths > 0 ? f.deaths : null;
  switch (f.kind) {
    case 'attack':
    case 'battle':
    case 'terror':
      return { channel: 'conflict', severity: sevFromDeaths(d, d ? 2 : 1), rule: `facts-${f.kind}` };
    case 'coup':
      return { channel: 'unrest', severity: 3, rule: 'facts-coup' };
    case 'riot':
    case 'protest':
      return { channel: 'unrest', severity: sevFromDeaths(d, d ? 2 : 1), rule: `facts-${f.kind}` };
    case 'disaster':
    case 'accident':
    case 'outbreak':
      return { channel: 'hazard', severity: sevFromDeaths(d, 1), rule: `facts-${f.kind}` };
    case 'ceasefire':
      return { channel: 'deescalation', severity: 1, rule: 'facts-ceasefire' };
    default:
      return { channel: 'info', severity: 0, rule: `facts-${f.kind}` };
  }
}
