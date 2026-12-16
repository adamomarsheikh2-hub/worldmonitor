// Where a news item happens, kept apart from the countries it merely mentions.
// The scoring side answers the same question for attacks and hazards
// (scoring/attribution.ts: target, not attacker); this adds the rules a feed of
// all kinds of news needs: who is speaking, countries named only for
// comparison or as a label ("pro-Palestine", "Syrian-born", "After Libya, …"),
// and US cities, which the tagger leaves to this file.
import { attribute } from '../scoring/attribution';
import { classifyText } from '../scoring/rules';
import { isActorAlias, isDemonym, OPEN_WATERS, tagMentions } from './geotag';

export interface Place {
  /** The part of `mentioned` that is named in passing only (a comparison, a nationality, "after Libya"). */
  passing?: string[];
  /** Where it happens or who it is about, the lead country first. */
  countries: string[];
  /** Countries only named in passing, as the attacker, or by a person's name. */
  mentioned: string[];
}

// "the British government", "Pakistani army": the state itself, not somebody's nationality.
const OFFICE_AFTER = /^\s+(?:government|parliament|president|prime minister|premier|cabinet|army|military|police|court|authorities|foreign minister)(?![\p{L}])/iu;

interface Mention {
  iso3: string;
  index: number;
  length: number;
}

// Text right before a country that makes it a comparison, a label or a past stop.
const PASSING_BEFORE =
  /(?:(?:^|\s)(?:after|unlike|like|than|besides|beyond|aside from|similar to|as in|compared (?:to|with)|following|since|amid)\s+(?:the\s+)?|(?:pro|anti|ex|non)-)$/i;
// Text right after it that makes it an adjective of somebody or something else.
const PASSING_AFTER =
  /^(?:-(?:born|origin|backed|linked|made|style|led|funded|owned|based|aligned|allied|occupied|American|Israeli)|\s+(?:descent|origin|ancestry|heritage|embassy|consulate|ambassador|diaspora|expats?))(?![\p{L}])/iu;
// A comma right after a "passing" opener is what makes "After Libya, …" one.
const OPENER = /^(?:After|Following|Besides|Like|Unlike|Since)\s/;
// People's offices, "the war in X", "X's invasion": background in a headline about something else.
const BACKGROUND_AFTER = /^(?:['’]s)?\s+(?:invasion|war)(?![\p{L}])/iu;

// "Name or office: quote" — the speaker's country leads, whatever the quote mentions.
const SPEAKER = /^\W{0,4}((?:[\p{L}.'’“”"-]+\s+){0,11}[\p{L}.'’“”"-]+)(?:\s+(?:on|to|about)\s+[^:]{3,50})?:\s+(?=\S)/u;
const NOT_SPEAKER = /^(?:breaking|new|update|updated|just in|watch|video|live|exclusive|urgent|alert|map|photos?|analysis|opinion|more|report|latest|developing|read more|wrap-?up|explainer|footage|reports?)$/i;
const LABEL_NOUN = /attack|strike|explosion|blast|earthquake|quake|flood|war|crisis|protest|dissent|revolution|briefing|study|review|killers|egg/i;

/** The speaker part of "X: quote" (its length), or 0. */
export function speakerPrefix(title: string): number {
  const m = SPEAKER.exec(title);
  if (!m) return 0;
  const who = m[1].trim();
  // "China: Earthquake survivors …" is a dateline, not a speaker.
  const place = tagMentions(who)[0];
  if (place && place.length >= who.length - 1 && !isActorAlias(who)) return 0;
  if (NOT_SPEAKER.test(who) || LABEL_NOUN.test(who)) return 0;
  // Names and offices are capitalised; a label sentence is not.
  const ws = who.split(/\s+/);
  const caps = ws.filter((w) => /^\W*\p{Lu}/u.test(w)).length;
  return caps >= Math.ceil(ws.length * 0.6) ? m[0].length : 0;
}

// US places, used only when no other country is named or they carry "in/at".
const US_PLACE =
  /(?<![\p{L}])(?:New York(?! Times| Post)(?: City)?|California|Texas|Florida|Los Angeles|Chicago|San Francisco|Milwaukee|Minneapolis|Minnesota|Houston|Philadelphia|Boston|Seattle|Detroit|Ohio|Michigan|Pennsylvania|Arizona|Colorado|Louisiana|Oklahoma|New Orleans|Las Vegas|Washington,? D\.?C\.?|Capitol Hill|US Senate|Marco Rubio|Rubio|Witkoff|Kushner|Hillary Clinton|Biden|JD Vance|Vance|Federal Reserve|FBI|CIA|Homeland Security|AOC|OpenAI|Nvidia)(?![\p{L}])/u;
const LEADERS: [RegExp, string][] = [
  [/(?<![\p{L}])Macron(?![\p{L}])/u, 'FRA'],
  [/(?<![\p{L}])Lula(?![\p{L}])/u, 'BRA'],
  [/(?<![\p{L}])(?:Starmer|Andy Burnham)(?![\p{L}])/u, 'GBR'],
  [/(?<![\p{L}])Merz(?![\p{L}])/u, 'DEU'],
  [/(?<![\p{L}])Modi(?![\p{L}])/u, 'IND'],
  [/(?<![\p{L}])Takaichi(?![\p{L}])/u, 'JPN'],
  [/(?<![\p{L}])Milei(?![\p{L}])/u, 'ARG'],
  [/(?<![\p{L}])Sikorski(?![\p{L}])/u, 'POL'],
  [/(?<![\p{L}])Eisenkot(?![\p{L}])/u, 'ISR'],
  [/(?<![\p{L}])Maduro(?![\p{L}])/u, 'VEN'],
  [/(?<![\p{L}])(?:Orb[aá]n|Magyar)(?![\p{L}])/u, 'HUN'],
];

function people(text: string): string[] {
  const out = LEADERS.filter(([re]) => re.test(text)).map(([, iso]) => iso);
  if (US_PLACE.test(text)) out.push('USA');
  return out;
}

const uniq = (xs: string[]) => [...new Set(xs)];

/**
 * The tagger reports each country's first mention only. Mentions in passing
 * are blanked and the text read again, so "Saudi-led coalition says … over
 * Riyadh" still finds Riyadh.
 */
function fromSentence(original: string): Place {
  let text = original;
  const dropped: string[] = [];
  for (let i = 0; i < 4; i++) {
    const p = tagMentions(text).filter((m) => isPassing(text, m));
    if (!p.length) break;
    for (const m of p) {
      dropped.push(m.iso3);
      text = text.slice(0, m.index) + ' '.repeat(m.length) + text.slice(m.index + m.length);
    }
  }
  const r = settle(text);
  if (!r.countries.length && dropped.length) return settle(original);
  const out = (xs: string[]) => uniq(xs).filter((i) => !r.countries.includes(i));
  return { countries: r.countries, mentioned: out([...r.mentioned, ...dropped]), passing: out([...dropped, ...(r.passing ?? [])]) };
}

function isPassing(text: string, m: Mention): boolean {
  const before = text.slice(Math.max(0, m.index - 28), m.index);
  const after = text.slice(m.index + m.length, m.index + m.length + 40);
  if (PASSING_AFTER.test(after) || BACKGROUND_AFTER.test(after)) return true;
  if (!PASSING_BEFORE.test(before)) return false;
  // "After Libya, Araghchi arrives in Niger", "deadliest after Ukraine"; but
  // "after Kyiv strike" / "following Iran talks" is the subject itself.
  return /-$/.test(before) || /^(?:\W|$)/.test(after.trimStart()) || (OPENER.test(text) && m.index < 24 && /^[^,]{0,12},/.test(after));
}

function settle(text: string): Place {
  const all: Mention[] = tagMentions(text);
  const word = (m: Mention) => text.slice(m.index, m.index + m.length);
  const firm = all.filter((m) => !isActorAlias(word(m)));
  if (firm.length) {
    const cls = classifyText(text);
    let lead: string[];
    if (cls.channel === 'conflict' || cls.channel === 'hazard' || cls.rule.startsWith('conflict')) {
      // An event: the place it hit, the attacker only as a mention.
      const where = attribute(text).filter((i) => firm.some((m) => m.iso3 === i));
      // "Tanker carrying 19 Indian seafarers attacked in Hormuz": the crew's
      // nationality is not the place, and open water has none.
      if (!where.length && OPEN_WATERS.test(text) && firm.every((m) => isDemonym(word(m)))) return { countries: [], mentioned: uniq(all.map((m) => m.iso3)) };
      lead = where.length ? where : firm.map((m) => m.iso3);
    } else {
      // Nationalities after real places: "Witkoff at Ukrainian border" keeps order,
      // "Syria arrests … Jordanian pilot" drops the pilot's.
      const places = firm.filter((m) => !isDemonym(word(m)));
      const demonyms = firm.filter((m) => isDemonym(word(m)));
      const subject = demonyms.filter((m) => m.index < 14 || !places.length || OFFICE_AFTER.test(text.slice(m.index + m.length, m.index + m.length + 24)));
      lead = [...subject, ...places].sort((a, b) => a.index - b.index).map((m) => m.iso3);
    }
    const countries = uniq(lead).slice(0, 4);
    // Countries named only by a nationality ("Jordanian pilot"), never as a place.
    const passing = uniq(firm.filter((m) => isDemonym(word(m)) && !firm.some((x) => x.iso3 === m.iso3 && !isDemonym(word(x)))).map((m) => m.iso3)).filter((i) => !countries.includes(i));
    return { countries, mentioned: uniq([...all.map((m) => m.iso3), ...people(text)]).filter((i) => !countries.includes(i)), passing };
  }
  // Only people or groups: the first names the story's country.
  const named = uniq([...all.map((m) => m.iso3), ...people(text)]);
  return { countries: named.slice(0, 2), mentioned: uniq(all.map((m) => m.iso3)).filter((i) => !named.slice(0, 2).includes(i)) };
}

/**
 * @param title headline (or a post's first lines)
 * @param body  summary or post text, read only when the headline names no place
 * @param feedIso3 the country whose search returned it, the fallback of last resort
 */
export function placeOf(title: string, body = '', feedIso3?: string): Place {
  const t = title.replace(/\s+/g, ' ').trim();
  const cut = speakerPrefix(t);
  if (cut) {
    const who = fromSentence(t.slice(0, cut).replace(/(?<![\p{L}])ex-/giu, '   ')); // "Ex-Colombian president: …"
    const quote = fromSentence(t.slice(cut));
    const speaker = who.countries.slice(0, 1);
    // One topic beside the speaker; the rest of a quote is talk about the world.
    const topic = who.countries.length > 1 ? who.countries.slice(1, 2) : quote.countries.slice(0, 1);
    const countries = uniq([...speaker, ...topic]);
    if (countries.length) return { countries, mentioned: uniq([...who.mentioned, ...quote.countries, ...quote.mentioned]).filter((i) => !countries.includes(i)) };
  }
  const head = fromSentence(t);
  if (head.countries.length) return head;
  const rest = body.replace(/\s+/g, ' ').trim();
  if (rest) {
    // First sentences only: the end of a post is background and signatures.
    const b = fromSentence(rest.slice(0, 320));
    if (b.countries.length) return { countries: b.countries.slice(0, 2), mentioned: uniq([...head.mentioned, ...b.mentioned, ...b.countries.slice(2)]) };
  }
  if (feedIso3 && !head.mentioned.length) return { countries: [feedIso3], mentioned: [] };
  return { countries: [], mentioned: head.mentioned };
}
