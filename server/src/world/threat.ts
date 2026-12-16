// Headline categories for the news feed, and the provisional threat score used
// for a country before the scorer (scoring/scorer.ts, method threat-v1.0) has
// run for it. The real score — baseline plus live channels, with its
// breakdown — comes from the scorer; this keyword share only fills the gap.
import type { RawArticle } from '../types';
import type { Breakdown } from '../scoring/scorer';
import { classifyText, deathsIn } from '../scoring/rules';
import { isOffTopic } from './newsfilter';
import { speakerPrefix } from './place';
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
  'fighting climate', 'strikes oil', 'strike oil', 'struck oil', 'strikes gas', 'strikes gold', 'elephant attack', 'elephant attacks', 'dog attack',
  'dog attacks', 'crocodile attack', 'animal attacks', 'assault ship', 'assault ships', 'political warfare', 'information warfare', 'attack on inflation', 'export crackdown', 'chip crackdown',
]);
// "war on/against X" is figurative unless X is a country or an armed group.
const WAR_ON = /(?<![\p{L}])wars? (?:on|against) ((?:the )?[\p{L}'’-]+(?: [\p{L}'’-]+)?)/giu;
const REAL_FOE = stems(['terror', 'militant', 'jihad', 'rebel', 'insurgent', 'cartel', 'gang', 'hamas', 'hezbollah', 'houthi', 'isis', 'islamic state', 'taliban', 'civilians', 'army', 'troops']);


const HYPOTHETICAL = stems([
  'could ', 'may ', 'might ', 'would ', 'will ', 'threatens', 'threatened to', 'threaten to', 'warns of', 'warned of',
  'plans to', 'vows to', 'vowed to', 'considering', 'fears of', 'risk of', 'prepares to', 'preparing to', 'ready to', 'if ',
]);
// Courts, studies and old cases stay out of "conflict" even with an attack verb.
const JUDICIAL_OR_STUDY = /(?<![\p{L}])(?:court|trial|tribunal|judge|sentenc\p{L}*|convict\p{L}*|charged|charges|indict\p{L}*|extradit\p{L}*|prosecut\p{L}*|inquiry|arrest\p{L}*|study|survey|opinion|lawsuit|retrain\p{L}*|talks|review|nominee|cocaine|cigarettes|narcotics|drugs|smuggl\p{L}*)(?![\p{L}])/iu;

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

const LABOUR = /(?<![\p{L}])(?:unions?|workers|walkouts?|flights|airlines?|air travel|pilots|nurses|teachers|pay (?:dispute|rise|deal)|general strike)(?![\p{L}])/iu;

function scrubWarOn(t: string): string {
  return t.replace(WAR_ON, (m, obj: string) => (tagCountries(obj).length > 0 || REAL_FOE.test(obj) ? m : ' '));
}

// "War" as background, not an event: prisoner swaps, the war being talked about,
// world wars, aircraft named after storms, "abuse epidemic".
const BACKGROUND =
  /(?<![\p{L}])(?:prisoners?[- ]of[- ]war|war prisoners?|pows?|war crimes?|war criminals?|war veterans?|war[- ]time|post-?war|world war (?:i+|one|two|1|2)|cold war|civil war|end(?:ing)? (?:the |of the )?war|(?:the )?war in \p{Lu}\p{L}+|\p{Lu}\p{L}+ war|(?:since|after|during|before) (?:the )?(?:start|beginning|outbreak) of the war|eurofighter typhoons?|typhoon (?:jets?|fighters?|aircraft)|(?:abuse|drug|opioid|loneliness|obesity|crime) epidemic|epidemic of \p{L}+|join(?:s|ed|ing)? forces|derail(?:s|ed|ing)? (?:(?:the|a|its|mcc|peace) )?(?:deal|compact|talks|plans?|process|bid|reforms?|agreement|efforts?)|mobili[sz]\p{L}* (?:the )?(?:(?:full|domestic|private|climate) )?(?:potential|resources|funds?|funding|finance|investments?|savings|capital|support|revenue)|humanitarian (?:aid|initiatives?|support|cargo|goods|corridors?|pause)|bomb (?:threat|scare|hoax)s?|no explosives?|trade truce|tariff truce)(?![\p{L}])/giu;
// Not a report of fighting: reports and studies, courts and arrests, arms deals,
// exercises, talks, swaps, opinion, profiles. Unless the headline says people
// were killed in an attack now, none of these is "armed conflict".
const NOT_FIGHTING = new RegExp(
  '(?<![\\p{L}])(?:stud(?:y|ies)|survey|poll|report (?:finds|says|shows|warns)|new report|annual report|index|ranking|tops? (?:the )?\\p{L}+ list|analysis|opinion|explain\\p{L}*|briefing|interview|profile|inside|how|why|what|' +
    'retrain\\p{L}*|veterans?|memorial|funeral|' +
    'court|trial|tribunal|judge|lawsuit|sentenc\\p{L}*|convict\\p{L}*|charged|indict\\p{L}*|extradit\\p{L}*|prosecut\\p{L}*|acquit\\p{L}*|inquiry|investigat\\p{L}*|arrest\\p{L}*|detain\\p{L}*|' +
    'exercises?|drills?|war games?|parade|unveil\\p{L}*|buys?|bought|purchas\\p{L}*|procure\\p{L}*|contracts?|sales?|sells?|deliver\\p{L}*|export\\p{L}*|manufactur\\p{L}*|production|budget|spending|' +
    'review|nominee|hearing|senators?|downplays?|reports?$|commission(?:s|ed)|stock markets?|shares|whether|for every|hybrid|cocaine|cigarettes|narcotics|drugs|smuggl\\p{L}*|talks|negotiat\\p{L}*|summit|declaration|swaps?|exchang\\p{L}*|ceasefire|truce|peace (?:deal|plan|talks|agreement)|disarm\\p{L}*|dissolv\\p{L}*|dissolution|recruit\\p{L}*|lure[sd]?|mercenar\\p{L}*|pipeline|' +
    'fears? (?:of|that)|risk(?:s|ing)?|at risk|tensions? (?:mount|rise|grow)|would|could|might|may|if|plans? to|threaten\\p{L}*|warn\\p{L}*|vow\\p{L}*|calls? (?:for|on)|urges?|condemn\\p{L}*)(?![\\p{L}])',
  'iu',
);
// An attack that is happening or just happened, stated as a fact.
const ATTACK_NOW =
  /(?<![\p{L}])(?:kill(?:s|ed|ing)|struck|strikes? (?:on|hits?|kills?)|hits?|shell(?:s|ed|ing)|bomb(?:s|ed|ards?|arded)|airstrikes?|air strikes?|drone (?:strikes?|attacks?)|missile (?:strikes?|attacks?)|attack(?:s|ed) (?:kill|in|near|\p{L}+ in)|attacks? on|opens? fire|opened fire|clash(?:es|ed)? (?:in|near|with|between|kill|leave)|ambush\p{L}*|intercept\p{L}*|fires? (?:\p{L}+[ -]){0,3}missiles?|shot down|shoots down|raids?|under attack|advance[sd]?|captur\p{L}*|seize[sd]?)(?![\p{L}])/iu;
// Talk, not news of an attack: a quote about what others do or should do.
const OPINION_VOICE = /(?<![\p{L}])(?:i|i'm|i’m|we|we're|we’re|our|my|me|us|you|should|must|need|want|believe|think|cannot|can't|can’t|they have been|never|always|if)(?![\p{L}])/iu;

export function classify(title: string, body = ''): ThreatCategory[] {
  const head = classifyOne(title);
  if (head.length || !body) return head;
  // The headline says nothing: the first sentence of the summary or post may
  // ("🗺 Approximate flight paths …: launched 8 missiles"), by the same rules.
  const first = body.replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s+(?=\p{Lu})/u)[0]?.slice(0, 260) ?? '';
  return first && !title.startsWith(first.slice(0, 60)) && !speakerPrefix(title) ? classifyOne(first, true) : head;
}

/** `strict`: a summary talks around its subject, so only an attack stated as a fact counts as conflict there. */
function classifyOne(title: string, strict = false): ThreatCategory[] {
  const raw = ` ${title.replace(/\s+/g, ' ')} `;
  if (isOffTopic(title)) return [];
  const t = scrubWarOn(raw.replace(BACKGROUND, ' ').replace(new RegExp(FIGURATIVE.source, 'giu'), ' '));
  const out = new Set<ThreatCategory>();
  const deaths = deathsIn(t);
  const cut = speakerPrefix(title.replace(/\s+/g, ' ').trim());
  // "Zelensky: they have been attacking hospitals" is a statement; "Air force:
  // Russia launched 120 drones overnight" is a report.
  const statement = cut > 0 && (OPINION_VOICE.test(t.slice(cut)) || !ATTACK_NOW.test(t.slice(cut)));
  if (statement) {
    if (ESCALATION.test(t)) out.add('escalation');
    return [...out];
  }
  const hypothetical = HYPOTHETICAL.test(t);

  const blastPhysical = BLAST.test(t) && BLAST_CONTEXT.test(t);
  const explosion = blastPhysical || /explosion|exploded|explodes/i.test(t);
  const industrial = INDUSTRIAL.test(t) && !ATTACK_WORDS.test(t);
  const unrest = UNREST.test(t) || COUP.test(t);

  // Terrorism: a perpetrator group, or a terror-type attack, in an attack context.
  const militaryBombing = /bomb/i.test(t) && MILITARY_ACTOR.test(t) && !TERROR_ACTOR.test(t);
  const kidnapByArmed = KIDNAP.test(t) && KIDNAP_ACTOR.test(t);
  const terrorAct = TERROR_ACT.test(t) && !militaryBombing && (!KIDNAP.test(t) || kidnapByArmed);
  if (!industrial && ((TERROR_ACTOR.test(t) && ATTACK_CONTEXT.test(t)) || terrorAct || (explosion && /\b(?:bomb\w*|suicide|ieds?|militants?|terror\w*|claimed)\b/i.test(t) && !militaryBombing))) {
    out.add('terror');
  }

  // Armed conflict: the scorer's own rules must read the headline as fighting,
  // strikes or an attack (a weapon or armed actor and an action, scoring/rules.ts).
  const c = classifyText(t.trim());
  const attackNow = ATTACK_NOW.test(t);
  const killedNow = deaths != null && attackNow;
  const aboutIt = NOT_FIGHTING.test(t);
  const police = /police|officers?/i.test(t) && !/gunm[ae]n|militant|rebel|insurgent|gang|cartel|troops|army/i.test(t);
  if (
    !industrial &&
    c.channel === 'conflict' &&
    !(unrest && police) &&
    !(strict && (!attackNow || aboutIt)) &&
    (killedNow || (attackNow && !JUDICIAL_OR_STUDY.test(t) && !hypothetical) || !aboutIt)
  ) {
    out.add('conflict');
  } else if (c.channel === 'conflict' && hypothetical) out.add('escalation');

  // Disasters, accidents, humanitarian emergencies.
  if (industrial || CRISIS.test(t) || c.channel === 'hazard' || (explosion && !out.has('terror') && !out.has('conflict'))) out.add('crisis');

  if (unrest) out.add('unrest');
  if (ESCALATION.test(t) || (THREATENS.test(t) && THREAT_OBJECT.test(t) && !LABOUR.test(t))) out.add('escalation');

  return [...out].sort((a, b) => CATS.indexOf(a) - CATS.indexOf(b));
}

/** threat-v2 bands, same as scoring/scorer.ts bandFor: 75 / 55 / 40 / 25. */
export function levelFor(score: number): ThreatLevel {
  if (score >= 75) return 'Severe';
  if (score >= 55) return 'High';
  if (score >= 40) return 'Elevated';
  if (score >= 25) return 'Guarded';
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
