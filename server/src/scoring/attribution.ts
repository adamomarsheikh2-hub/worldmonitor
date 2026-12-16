// Which country an event belongs to (threat score design, phase 1): where it
// happened or which country was targeted, not the dateline or the actor.
// "Israeli strikes on Gaza" belongs to Palestine; "Russian missile hits Kyiv"
// to Ukraine. Extracted facts (DeepSeek's "where") override these rules.
import { tagMentions, isDemonym, isActorAlias, OPEN_WATERS } from '../world/geotag';

// A country named right after one of these is where it happened / the target.
// Not "from": "Missile from Iran hits Israel" — Iran is the origin, not the target.
const TARGET_BEFORE = /(?:^|\s)(?:in|on|at|across|into|inside|against|near|over|off|hits?|struck|strikes?|targets?|invades?|attacks?|bombs?|shells?)\s+(?:an?\s+|the\s+|northern\s+|southern\s+|eastern\s+|western\s+|central\s+)?$/i;

// A country named right before one of these is the attacker, not the place.
const ACTOR_AFTER = /^\s*(?:-led\s+|-backed\s+|'s\s+|’s\s+)?(?:air\s*strikes?|airstrikes?|strikes?|attacks?|forces|troops|army|military|drones?|missiles?|shelling|bombing|raids?|jets|warplanes|navy|soldiers|coalition|artillery)\b/i;

/**
 * Countries an event should count for.
 * @param title the headline
 * @param feedIso3 the country whose news feed carried it, if any
 */
export function attribute(title: string, feedIso3?: string): string[] {
  const all = tagMentions(title);
  // "Indian crew missing near Hormuz", "Killing of Chinese chef sparks
  // protests": the victims' nationality is not where it happened. When another
  // place is named (a country, or open water), nationalities don't count; when
  // nothing else is named, the feed that carried it is the better guess.
  const nationals = all.filter((m) => isNationality(title, m));
  const places = all.filter((m) => !isNationality(title, m));
  if (!places.length && nationals.length) {
    if (feedIso3 && !nationals.some((m) => m.iso3 === feedIso3)) return [feedIso3];
    if (OPEN_WATERS.test(title)) return [];
  }
  const mentions = places.length ? places : all;
  if (mentions.length === 0) return feedIso3 ? [feedIso3] : [];

  const targets = mentions.filter(
    (m) =>
      // "Russia helps foil Niger coup": the coup's country is the place.
      COUP_AFTER.test(title.slice(m.index + m.length, m.index + m.length + 32)) ||
      // "Iran says its Kuwait attack hit …"
      /(?:^|\s)(?:its|their)\s+$/i.test(title.slice(Math.max(0, m.index - 8), m.index)) ||
      (TARGET_BEFORE.test(title.slice(Math.max(0, m.index - 24), m.index)) &&
        // "killed in Saudi strike on …": a demonym before a military noun is the actor.
        !ACTOR_AFTER.test(title.slice(m.index + m.length, m.index + m.length + 32))),
  );
  // "Attack on US base in Kuwait": the base's owner is not the place when the
  // place is named too; the host country is.
  const hosted = targets.filter((m) => !INSTALLATION_AFTER.test(title.slice(m.index + m.length, m.index + m.length + 32)));
  if (hosted.length && hosted.length < targets.length) return [...new Set(hosted.map((m) => m.iso3))].slice(0, 2);
  if (targets.length) return [...new Set(targets.map((m) => m.iso3))].slice(0, 2);

  const isActor = (m: { index: number; length: number }) => ACTOR_AFTER.test(title.slice(m.index + m.length, m.index + m.length + 32));
  const named = mentions.map((m) => m.iso3);
  // The feed's own country named only as the attacker, another as the place:
  // "Yemen's Houthis say 7 killed in Saudi strike" belongs to Yemen.
  const others = mentions.filter((m) => m.iso3 !== feedIso3 && !isActor(m)).map((m) => m.iso3);
  const feedMention = mentions.find((m) => m.iso3 === feedIso3);
  if (feedMention && isActor(feedMention) && others.length) return [...new Set(others)].slice(0, 2);
  if (feedIso3 && named.includes(feedIso3)) return [feedIso3];
  // Carried by one country's feed but only about others: count it for those,
  // leaving out attackers when a place is also named ("Kuwait condemns
  // Iranian drone attacks" is Kuwait's).
  const notActors = mentions.filter((m) => !isActor(m)).map((m) => m.iso3);
  return [...new Set(notActors.length ? notActors : named)].slice(0, feedIso3 ? 2 : 3);
}

// A country's base, embassy or troops abroad ("US base", "American embassy").
const INSTALLATION_AFTER = /^\s*(?:'s\s+|’s\s+)?(?:military\s+|air\s+|naval\s+|army\s+)?(?:base|bases|airbase|airbases|embassy|consulate|outpost|garrison|troops|forces|soldiers|personnel)(?![\p{L}])/iu;

// A country named right before "coup" is where the coup happened.
const COUP_AFTER = /^\s*(?:'s\s+|’s\s+)?(?:(?:failed|foiled|attempted|thwarted|military|army|alleged)\s+)?(?:coup|putsch)\b/i;

// A demonym before a person noun is a nationality ("Chinese chef", "Indian crew").
const NATIONALITY_AFTER =
  /^\s*(?:[\p{L}-]+\s+)?(?:man|woman|men|women|boy|girl|child|children|teen|teenager|nationals?|citizens?|tourists?|workers?|crew|crews|crewmen|sailors?|seafarers?|chef|cook|students?|journalists?|reporters?|doctors?|nurses?|engineers?|businessman|businesswoman|pilgrims?|migrants?|expats?|hostages?|family|couple|priest|nun|residents?|travell?ers?|fisherm[ae]n|truckers?|drivers?|actor|actress|influencer|vlogger|teachers?|professor|researchers?)(?![\p{L}])/iu;
function isNationality(title: string, m: { index: number; length: number }): boolean {
  return isDemonym(title.slice(m.index, m.index + m.length)) && NATIONALITY_AFTER.test(title.slice(m.index + m.length, m.index + m.length + 40));
}

/**
 * True when the headline names a place: a country mention that is neither an
 * attacker ("Israeli strikes"), a person or group ("Putin", "Hamas") nor a
 * nationality ("Chinese chef"). Without one, DeepSeek's "where" stands alone.
 */
export function namesPlace(title: string): boolean {
  return tagMentions(title).some(
    (m) =>
      !isNationality(title, m) &&
      !isActorAlias(title.slice(m.index, m.index + m.length)) &&
      !ACTOR_AFTER.test(title.slice(m.index + m.length, m.index + m.length + 32)),
  );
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
