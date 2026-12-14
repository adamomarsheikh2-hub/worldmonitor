// Which country an event belongs to (threat score design, phase 1): where it
// happened or which country was targeted, not the dateline or the actor.
// "Israeli strikes on Gaza" belongs to Palestine; "Russian missile hits Kyiv"
// to Ukraine. Extracted facts (DeepSeek's "where") override these rules.
import { tagMentions } from '../world/geotag';

// A country named right after one of these is where it happened / the target.
const TARGET_BEFORE = /(?:^|\s)(?:in|on|at|across|into|inside|against|near|over|off|from|hits?|struck|strikes?|targets?|invades?|attacks?|bombs?|shells?)\s+(?:the\s+|northern\s+|southern\s+|eastern\s+|western\s+|central\s+)?$/i;

// A country named right before one of these is the attacker, not the place.
const ACTOR_AFTER = /^\s*(?:-led\s+|-backed\s+|'s\s+|’s\s+)?(?:air\s*strikes?|airstrikes?|strikes?|attacks?|forces|troops|army|military|drones?|missiles?|shelling|bombing|raids?|jets|warplanes|navy|soldiers|coalition|artillery)\b/i;

/**
 * Countries an event should count for.
 * @param title the headline
 * @param feedIso3 the country whose news feed carried it, if any
 */
export function attribute(title: string, feedIso3?: string): string[] {
  const mentions = tagMentions(title);
  if (mentions.length === 0) return feedIso3 ? [feedIso3] : [];

  const targets = mentions.filter(
    (m) =>
      TARGET_BEFORE.test(title.slice(Math.max(0, m.index - 24), m.index)) &&
      // "killed in Saudi strike on …": a demonym before a military noun is the actor.
      !ACTOR_AFTER.test(title.slice(m.index + m.length, m.index + m.length + 32)),
  );
  if (targets.length) return [...new Set(targets.map((m) => m.iso3))].slice(0, 2);

  const isActor = (m: { index: number; length: number }) => ACTOR_AFTER.test(title.slice(m.index + m.length, m.index + m.length + 32));
  const named = mentions.map((m) => m.iso3);
  // The feed's own country named only as the attacker, another as the place:
  // "Yemen's Houthis say 7 killed in Saudi strike" belongs to Yemen.
  const others = mentions.filter((m) => m.iso3 !== feedIso3 && !isActor(m)).map((m) => m.iso3);
  const feedMention = mentions.find((m) => m.iso3 === feedIso3);
  if (feedMention && isActor(feedMention) && others.length) return [...new Set(others)].slice(0, 2);
  if (feedIso3 && named.includes(feedIso3)) return [feedIso3];
  // Carried by one country's feed but only about others: count it for those.
  return named.slice(0, feedIso3 ? 2 : 3);
}

// Active attack predicates only: "killed" is left out ("Russian forces killed
// in Ukraine" reports losses, not an attack).
const ATTACK_VERB = '(?:kill|kills|strike|strikes|struck|hit|hits|bomb|bombs|bombed|shell|shells|shelled|attack|attacks|attacked|launch|launches|launched|pound|pounds|pounded|target|targets|targeted|raid|raids|raided|invade|invades|invaded|fire|fires|fired|seize|seizes|seized|capture|captures|captured|destroy|destroys|destroyed)';
// The attacker is the headline's subject: a country named after the first
// attack verb is its object ("Iran claims it targeted US drone centre in Kuwait").
// Weapon nouns don't count ("Russian drones hit Kyiv"), nor a short label
// before a colon ("Drone attack: Russia strikes Kyiv").
const FIRST_ATTACK = new RegExp(`(?<![\\p{L}])${ATTACK_VERB}(?![\\p{L}])`, 'iu');
const LABEL = /^(?:[^:]{0,30}):\s+/;
function firstAttackIndex(title: string): number {
  const label = LABEL.exec(title);
  const from = label && label[0].trim().split(/\s+/).length <= 4 ? label[0].length : 0;
  const m = FIRST_ATTACK.exec(title.slice(from));
  return m ? from + m.index : -1;
}
// "US drone centre", "US missile base": a weapon word naming a facility is a target.
const FACILITY_AFTER = /^\s*(?:-|\s)?(?:control|command|communications?|guidance|operations?|launch|storage|production)?\s*(?:-\s*)?(?:centre|center|hub|base|bases|facility|facilities|depot|site|factory|plant|programme|program|maker|makers|deal|sale|sales|purchase|stockpile|shield|defen[cs]e)\b/i;
// A country named right before an attack verb did it ("Israel kills 29 …",
// "Russia strikes Ukraine's grid").
// Also "Iran claims it targeted …", "Israel says it struck …".
const ACTOR_VERB = new RegExp(`^\\s*(?:'s\\s+|’s\\s+)?(?:(?:claims?|says?|said|confirms?)\\s+(?:it\\s+|its\\s+\\w+\\s+)?(?:has\\s+|had\\s+)?)?${ATTACK_VERB}\\b`, 'i');
// An attack noun right after the country is the attack itself ("Russian attacks", "Israeli strikes").
const ATTACK_NOUN = /^\s*(?:-led\s+|'s\s+|’s\s+)?(?:air\s*strikes?|airstrikes?|strikes?|attacks?|drones?|missiles?|shelling|bombing|bombardment|raids?|artillery|offensive)\b/i;
// A military noun needs an active verb after it ("Russian forces seize …"), not a passive report.
const FORCE_THEN_VERB = new RegExp(`^\\s*(?:-led\\s+|-backed\\s+|'s\\s+|’s\\s+)?(?:forces|troops|army|military|soldiers|navy|jets|warplanes|coalition)\\s+${ATTACK_VERB}\\b`, 'i');

/**
 * Countries that carried out the attack a headline reports (belligerent
 * credit for threat-v2): named before a military noun ("Israeli strikes",
 * "Russian forces") or an attack verb ("Israel kills"), and not themselves a
 * target in the same headline.
 */
export function actorsOf(title: string): string[] {
  const mentions = tagMentions(title);
  const out = new Set<string>();
  const targeted = new Set<string>();
  const first = firstAttackIndex(title);
  for (const m of mentions) {
    const before = title.slice(Math.max(0, m.index - 24), m.index);
    const after = title.slice(m.index + m.length, m.index + m.length + 32);
    const noun = ATTACK_NOUN.exec(after);
    const facility = noun != null && FACILITY_AFTER.test(after.slice(noun.index + noun[0].length));
    if (TARGET_BEFORE.test(before) || (first >= 0 && first < m.index)) targeted.add(m.iso3);
    else if ((noun && !facility) || ACTOR_VERB.test(after) || FORCE_THEN_VERB.test(after)) out.add(m.iso3);
  }
  for (const t of targeted) out.delete(t);
  return [...out];
}
