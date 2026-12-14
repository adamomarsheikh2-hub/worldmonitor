// Headline categories for the news feed, and the provisional threat score used
// for a country before the scorer (scoring/scorer.ts, method threat-v1.0) has
// run for it. The real score — baseline plus live channels, with its
// breakdown — comes from the scorer; this keyword share only fills the gap.
import type { RawArticle } from '../types';
import type { Breakdown } from '../scoring/scorer';
import { deathsIn } from '../scoring/rules';
import { tagCountries } from './geotag';
import { isAggregated, sameStory, titleTokens } from '../lib/dedupe';

export type ThreatCategory = 'conflict' | 'terror' | 'unrest' | 'crisis' | 'escalation';
export type ThreatLevel = 'Stable' | 'Guarded' | 'Elevated' | 'High' | 'Severe';

export interface Headline {
  title: string;
  source: string;
  url: string;
  publishedMs: number;
  categories: ThreatCategory[];
  /** Categories the keyword rules matched. */
  kw?: ThreatCategory[];
}

export interface Threat {
  score: number;
  level: ThreatLevel;
  /** Recency-weighted flagged-headline share per category (0-100). */
  split: Record<ThreatCategory, number>;
  flagged: number;
  total: number;
  /** 'v1' = the scorer's score with a breakdown; 'provisional' = keyword share before the first run. */
  method: 'v1' | 'provisional';
  breakdown?: Breakdown;
}

// ---- Keyword categories -------------------------------------------------------
// A lone alarming word is not enough: terrorism needs an attack or a known
// perpetrator, conflict needs an armed action (or an unambiguous conflict
// term), and an explosion at a factory or mine is an accident (crisis).
// Sport, culture and figurative uses ("war on DEI", "offensive power",
// "export crackdown") are screened out first. Ideas follow scoring/rules.ts.
const CATS: ThreatCategory[] = ['conflict', 'terror', 'unrest', 'crisis', 'escalation'];
const WEIGHT: Record<ThreatCategory, number> = { conflict: 1, terror: 1, unrest: 0.7, crisis: 0.5, escalation: 0.8 };

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Matches at a word start (stems). */
const stems = (list: string[]) => new RegExp(`(?<![\\p{L}])(?:${list.map(esc).join('|')})`, 'iu');
/** Whole words / phrases only. */
const words = (list: string[]) => new RegExp(`(?<![\\p{L}])(?:${list.map(esc).join('|')})(?![\\p{L}])`, 'iu');

// Phrases that look violent but are not.
const FIGURATIVE = words([
  'price war', 'trade war', 'tariff war', 'war of words', 'culture war', 'culture wars', 'bidding war', 'talent war',
  'console war', 'star wars', 'war chest', 'war room', 'heart attack', 'panic attack', 'shark attack', 'cyberattack',
  'cyber attack', 'cyber-attack', 'ransomware attack', 'hunger strike', 'lightning strike', 'strike a deal',
  'strikes a deal', 'struck a deal', 'strike deal', 'kill switch', 'killer app', 'box office', 'shot at the title',
  'bombshell', 'think tank', 'think tanks', 'offensive power', 'offensive line', 'offensive lineman', 'offensive tackle',
  'offensive coordinator', 'offensive player', 'charm offensive', 'diplomatic offensive', 'legal offensive',
  'media offensive', 'offensive remark', 'offensive remarks', 'offensive comment', 'offensive comments',
  'offensive content', 'offensive post', 'offensive joke', 'offensive tweet', 'fighting corruption', 'fighting fire',
  'fighting fires', 'fighting for', 'fighting back', 'fighting chance', 'firefighting', 'fighting inflation',
  'fighting climate', 'attack on inflation', 'export crackdown', 'chip crackdown',
]);
// "war on/against X" is figurative unless X is a country or an armed group.
const WAR_ON = /(?<![\p{L}])wars? (?:on|against) ((?:the )?[\p{L}'’-]+(?: [\p{L}'’-]+)?)/giu;
const REAL_FOE = stems(['terror', 'militant', 'jihad', 'rebel', 'insurgent', 'cartel', 'gang', 'hamas', 'hezbollah', 'houthi', 'isis', 'islamic state', 'taliban', 'civilians', 'army', 'troops']);

// Sport, betting, culture: never a threat event.
const SPORT = stems([
  'premier league', 'champions league', 'europa league', 'la liga', 'serie a', 'bundesliga', 'ligue 1', 'nfl', 'nba', 'nhl',
  'mlb', 'ufc', 'formula 1', 'formula one', 'grand prix', 'world cup', 'super bowl', 'playoff', 'transfer window', 'striker',
  'midfielder', 'quarterback', 'touchdown', 'innings', 'wicket', 'fixture', 'betting', 'sportsbook', 'betting odds', 'odds to win', 'esports',
  'e-sports', 'high school', 'varsity', 'football', 'soccer', 'basketball', 'baseball', 'cricket', 'rugby', 'tennis',
  'volleyball', 'hockey', 'semifinal', 'semi-final', 'quarterfinal', 'quarter-final', 'qualifier', 'friendly match',
  'scoreless', 'hat-trick', 'hat trick', 'goalkeeper', 'head coach', 'squad list', 'named in squad', 'cup squad', 'starting xi',
]);
const NOT_EVENT = stems([
  'anniversary', 'commemorat', 'years after', 'years since', 'decades after', 'movie', 'film ', 'films ', 'netflix', 'novel ',
  'documentary', 'podcast', 'trailer', 'video game', 'museum', 'exhibition', 'review:', 'quiz', 'crossword', 'opinion:',
]);

// ---- conflict ----
const CONFLICT_STRONG = stems([
  'airstrike', 'air strike', 'air raid', 'shelling', 'bombardment', 'bombard', 'artillery', 'massacre', 'drone strike',
  'missile strike', 'missile attack', 'rocket attack', 'rocket fire', 'ground offensive', 'military offensive',
  'counteroffensive', 'counter-offensive', 'gunfire', 'gunbattle', 'gun battle', 'firefight ', 'firefights', 'clashes', 'heavy fighting',
  'fierce fighting', 'fighting in', 'fighting between', 'fighting erupt', 'killed in fighting', 'insurgen', 'guerrilla',
  'militia', 'rebels', 'paramilitar', 'armed group', 'armed conflict', 'deadliest conflict', 'frontline', 'front line',
  'invasion', 'ceasefire', 'cease-fire', 'truce', 'genocide', 'warplane', 'war crimes',
]);
// "war" itself, after figurative uses are scrubbed.
const WAR = words(['war', 'wars', 'wartime', 'war-torn']);
const ACTION = stems([
  'attack', 'strike', 'strikes', 'struck', 'shell', 'bomb', 'clash', 'kill', 'raid', 'ambush', 'shot ', 'shoot', 'opened fire',
  'fire on', 'fired on', 'fires missile', 'fired missile', 'launches missile', 'launched missile', 'hit ', 'hits ', 'assault',
  'massacre', 'executed', 'behead', 'wound', 'injur', 'seize', 'captur', 'downed', 'shot down', 'intercept',
]);
const ARMED = stems([
  'missile', 'rocket', 'drone', 'artillery', 'warplane', 'fighter jet', 'tank ', 'tanks', 'mortar', 'troops', 'army',
  'soldier', 'forces', 'military', 'militia', 'militant', 'rebel', 'insurgent', 'guerrilla', 'dissident', 'gunmen', 'gunman',
  'jihadist', 'paramilitar', 'hamas', 'hezbollah', 'houthi', 'idf', 'rsf', 'taliban', 'isis', 'islamic state', 'al-shabaab',
  'al shabaab', 'boko haram', 'wagner', 'navy', 'warship', 'sniper', 'grenade', 'explosive', 'ied', 'car bomb', 'cartel',
  'gang', 'armed', 'bandit', 'death squad', 'police', 'security forces', 'terrorist', 'extremist', 'air defense', 'air defence',
]);
// Procurement, production and legal process about arms or armed groups.
const NOT_ACTION = stems([
  'orders', 'ordered', 'order for', 'buys', 'bought', 'purchase', 'procure', 'contract', 'deliver', 'sale ', 'sales', 'sells',
  'export', 'manufactur', 'production', 'unveil', 'test-fire', 'test fire', 'parade', 'exercise', 'drill', 'budget',
  'extradit', 'sentenced', 'convicted', 'trial', 'charged', 'indicted', 'court', 'lawsuit', 'acquitted', 'ruling', 'icj', 'tribunal',
]);
const HYPOTHETICAL = stems([
  'could ', 'may ', 'might ', 'would ', 'will ', 'threatens', 'threatened to', 'threaten to', 'warns of', 'warned of',
  'plans to', 'vows to', 'vowed to', 'considering', 'fears of', 'risk of', 'prepares to', 'preparing to', 'ready to', 'if ',
]);
const VIOLENT_DEATH = stems(['violence', 'violent', 'attack', 'gunmen', 'gunman', 'armed', 'clash', 'shot', 'shooting', 'ambush', 'massacre', 'bomb']);

// ---- terrorism: a perpetrator group or an attack mode typical of terrorism ----
const TERROR_ACTOR = stems([
  'islamic state', 'isis', 'isil', 'al-shabaab', 'al shabaab', 'boko haram', 'al-qaeda', 'al qaeda', 'aqap', 'aqim', 'jnim',
  'iswap', 'tehrik-i-taliban', 'ttp ', 'lashkar', 'jaish', 'jihadist', 'terrorist', 'terrorists', 'terror group',
  'suicide bomber', 'extremists',
]);
const TERROR_ACT = stems([
  'terror attack', 'terrorist attack', 'terror plot', 'act of terror', 'suicide bomb', 'suicide attack', 'car bomb',
  'truck bomb', 'ied', 'bomb attack', 'bombing', 'hostage', 'kidnap', 'abduct', 'mass shooting', 'stabbing attack',
]);
const ATTACK_CONTEXT = stems([
  'attack', 'bomb', 'kill', 'dead', 'blast', 'explosion', 'shoot', 'shot', 'gunmen', 'gunman', 'hostage', 'kidnap',
  'abduct', 'stab', 'massacre', 'claim', 'plot', 'suicide', 'militant', 'jihad', 'terror',
]);
// Military bombing (an army, air force or named state) is conflict, not terrorism.
const MILITARY_ACTOR = stems(['air force', 'airstrike', 'air strike', 'warplane', 'military', 'army', 'troops', 'israeli', 'russian', 'ukrainian', 'idf', 'navy', 'artillery', 'shelling']);
// Kidnap/hostage alone is often crime or custody; needs an armed group.
const KIDNAP = stems(['hostage', 'kidnap', 'abduct']);
const KIDNAP_ACTOR = stems(['gunmen', 'gunman', 'militant', 'jihadist', 'bandit', 'rebel', 'armed', 'insurgent', 'terror', 'extremist', 'boko haram', 'al-shabaab', 'islamic state', 'isis', 'hamas']);

// ---- crisis: disasters, accidents, humanitarian emergencies ----
const CRISIS = stems([
  'famine', 'humanitarian', 'refugee', 'displace', 'cholera', 'outbreak', 'earthquake', 'quake', 'tsunami', 'flood',
  'cyclone', 'hurricane', 'typhoon', 'tornado', 'landslide', 'mudslide', 'wildfire', 'bushfire', 'forest fire', 'volcan',
  'eruption', 'hunger', 'starvation', 'drought', 'heatwave', 'heat wave', 'epidemic', 'pandemic', 'ebola', 'mpox',
  'evacuat', 'avalanche', 'building collapse', 'bridge collapse', 'mine collapse', 'collapsed building', 'derail', 'train crash',
  'plane crash', 'air crash', 'bus crash', 'helicopter crash', 'capsize', 'ship sank', 'boat sank', 'ferry sank', 'vessel sank', 'shipwreck', 'gas leak',
  'chemical leak', 'dam burst', 'stampede', 'mine accident', 'fire kills', 'fire killed', 'deadly fire', 'building fire',
  'factory fire', 'blaze', 'explosion', 'explosions',
]);
// "Blast" is often figurative ("blasts critics"): physical only with context.
const BLAST = words(['blast', 'blasts']);
const BLAST_CONTEXT = stems(['deadly', 'kill', 'dead', 'injur', 'wound', 'factory', 'plant', 'mine', 'gas', 'fire', 'explosi', 'depot', 'warehouse', 'port', 'bomb', 'attack', 'suicide', 'disaster', 'victim', 'survivor']);
// An explosion at a works (or a mine/plant blast) with no attacker is an accident.
const INDUSTRIAL = /(?:explosives?|munitions?|ammunition|fireworks?|chemical|gas|coal|oil)\s+(?:factory|plant|depot|warehouse|works|mine|refinery|facility)|(?:factory|plant|depot|warehouse|refinery|mine|pipeline|mill|facility|tanker|boiler)\s+(?:blast|explosion|fire)|(?:mine|factory|plant)\b.*\b(?:blast|explosion)|(?:blast|explosion)\b.*\b(?:factory|plant|mine|depot|refinery|warehouse|workers)\b/i;
const ATTACK_WORDS = /attack|strike|drone|missile|sabotage|bomb(?:ed|ing|er)|shell(?:ed|ing)|terror|militant|insurgent|claimed/i;

// ---- unrest ----
const UNREST = stems([
  'protest', 'riot', 'junta', 'curfew', 'state of emergency', 'unrest', 'demonstrators', 'tear gas', 'teargas',
  'martial law', 'uprising', 'impeach', 'opposition leader arrested', 'election violence', 'mass arrest', 'general strike',
  'crackdown on protest', 'crackdown on demonstrat', 'crackdown on dissent', 'crackdown on opposition',
  'crackdown on activist', 'crackdown on journalist', 'crackdown on critics', 'violent crackdown', 'deadly crackdown',
  'water cannon', 'storm parliament', 'stormed parliament',
]);
const COUP = words(['coup', 'coups', 'coup attempt', "coup d'état", 'coup d’état']);

// ---- escalation ----
const ESCALATION = stems([
  'nuclear test', 'nuclear threat', 'nuclear weapon', 'nuclear warhead', 'nuclear arsenal', 'nuclear strike', 'nuclear drill',
  'mobiliz', 'mobilis', 'ultimatum', 'sanction', 'blockade', 'military exercise', 'military drills', 'war games', 'warship',
  'border tension', 'airspace violation', 'violated airspace', 'retaliat', 'military buildup', 'troop buildup', 'escalat',
  'expels ambassador', 'expels diplomat', 'recalls ambassador', 'ballistic missile', 'missile launch', 'missile test',
  'fires missile', 'fired missile', 'launches missile', 'hypersonic',
]);
const THREATENS = stems(['threatens', 'threatened', 'threat to']);
const THREAT_OBJECT = stems(['strike', 'attack', 'war', 'military', 'retaliat', 'invade', 'nuclear', 'missile', 'troops', 'force']);

function scrubWarOn(t: string): string {
  return t.replace(WAR_ON, (m, obj: string) => (tagCountries(obj).length > 0 || REAL_FOE.test(obj) ? m : ' '));
}

export function classify(title: string): ThreatCategory[] {
  const raw = ` ${title.replace(/\s+/g, ' ')} `;
  if (SPORT.test(raw) || NOT_EVENT.test(raw)) return [];
  const t = scrubWarOn(raw.replace(new RegExp(FIGURATIVE.source, 'giu'), ' '));
  const out = new Set<ThreatCategory>();
  const deaths = deathsIn(t);
  const hypothetical = HYPOTHETICAL.test(t);

  const blastPhysical = BLAST.test(t) && BLAST_CONTEXT.test(t);
  const explosion = blastPhysical || /explosion|exploded|explodes/i.test(t);
  const industrial = INDUSTRIAL.test(t) && !ATTACK_WORDS.test(t);

  // Terrorism: a perpetrator group, or a terror-type attack, in an attack context.
  const militaryBombing = /bomb/i.test(t) && MILITARY_ACTOR.test(t) && !TERROR_ACTOR.test(t);
  const kidnapByArmed = KIDNAP.test(t) && KIDNAP_ACTOR.test(t);
  const terrorAct = TERROR_ACT.test(t) && !militaryBombing && (!KIDNAP.test(t) || kidnapByArmed);
  if (!industrial && ((TERROR_ACTOR.test(t) && ATTACK_CONTEXT.test(t)) || terrorAct || (explosion && /\b(?:bomb\w*|suicide|ieds?|militants?|terror\w*|claimed)\b/i.test(t) && !militaryBombing))) {
    out.add('terror');
  }

  // Armed conflict.
  // Protesters clashing with police is unrest, not armed conflict.
  const unrest = UNREST.test(t) || COUP.test(t);
  const armedActor = unrest ? ARMED.test(t.replace(/police|security forces/gi, ' ')) : ARMED.test(t);
  const armedAction = ACTION.test(t) && armedActor && !(NOT_ACTION.test(t) && deaths == null);
  // Legal / procurement framing ("genocide ruling", "orders missiles") is not
  // fighting unless someone was hurt or an attack is reported.
  const paperwork = NOT_ACTION.test(t) && deaths == null && !ACTION.test(t);
  const conflict =
    !industrial &&
    !paperwork &&
    (CONFLICT_STRONG.test(t) || WAR.test(t) || armedAction || (deaths != null && VIOLENT_DEATH.test(t) && !CRISIS.test(t)));
  if (conflict) {
    if (hypothetical && deaths == null && !CONFLICT_STRONG.test(t) && !WAR.test(t)) out.add('escalation');
    else out.add('conflict');
  }

  // Disasters, accidents, humanitarian emergencies.
  if (industrial || CRISIS.test(t) || (explosion && !out.has('terror') && !out.has('conflict'))) out.add('crisis');

  if (unrest) out.add('unrest');
  if (ESCALATION.test(t) || (THREATENS.test(t) && THREAT_OBJECT.test(t))) out.add('escalation');

  return [...out].sort((a, b) => CATS.indexOf(a) - CATS.indexOf(b));
}

/** Bands from the threat score design: 80 / 65 / 50 / 30 (Severe ≈ the doc's Critical, Stable ≈ Low). */
export function levelFor(score: number): ThreatLevel {
  if (score >= 80) return 'Severe';
  if (score >= 65) return 'High';
  if (score >= 50) return 'Elevated';
  if (score >= 30) return 'Guarded';
  return 'Stable';
}

function recency(ms: number, now: number): number {
  const h = (now - ms) / 3600000;
  if (h < 24) return 1;
  if (h < 48) return 0.75;
  return 0.5;
}

export function toHeadlines(raw: RawArticle[]): Headline[] {
  // One entry per story (lib/dedupe.ts): the same event from seven outlets is
  // one headline; an original outlet is preferred over a syndicated copy.
  const kept: { h: Headline; tokens: Set<string> }[] = [];
  for (const a of raw) {
    const tokens = titleTokens(a.title);
    const dup = kept.find((k) => k.h.title.toLowerCase() === a.title.toLowerCase() || sameStory(k.tokens, tokens));
    if (dup && !(isAggregated(dup.h.source, dup.h.title) && !isAggregated(a.source, a.title))) continue;
    const cats = classify(a.title);
    const h: Headline = { ...a, categories: cats, kw: cats };
    if (dup) Object.assign(dup, { h, tokens });
    else kept.push({ h, tokens });
  }
  return kept.map((k) => k.h).sort((a, b) => b.publishedMs - a.publishedMs);
}

export function scoreThreat(headlines: Headline[], now = Date.now()): Threat {
  const split = Object.fromEntries(CATS.map((c) => [c, 0])) as Record<ThreatCategory, number>;
  const sample = headlines.slice(0, 40);
  let index = 0;
  let weightSum = 0;
  let flagged = 0;
  for (const h of sample) {
    const r = recency(h.publishedMs, now);
    weightSum += r;
    if (h.categories.length === 0) continue;
    flagged += 1;
    const w = Math.max(...h.categories.map((c) => WEIGHT[c]));
    // Several families in one headline (e.g. conflict + escalation) compound a little.
    index += r * w * (1 + 0.15 * (h.categories.length - 1));
    for (const c of h.categories) split[c] += r;
  }
  // Sparse coverage shouldn't read as alarming: normalise over at least 12.
  const denom = Math.max(weightSum, 12 * 0.75);
  const ratio = index / denom;
  const score = Math.max(2, Math.min(98, Math.round(100 * (1 - Math.exp(-2.6 * ratio)))));
  for (const c of CATS) split[c] = Math.round((100 * split[c]) / Math.max(weightSum, 1));
  return { score, level: levelFor(score), split, flagged, total: sample.length, method: 'provisional' };
}
