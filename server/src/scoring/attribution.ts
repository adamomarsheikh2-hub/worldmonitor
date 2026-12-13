// Which country an event belongs to (threat score design, phase 1): where it
// happened or which country was targeted, not the dateline or the actor.
// "Israeli strikes on Gaza" belongs to Palestine; "Russian missile hits Kyiv"
// to Ukraine. Extracted facts (DeepSeek's "where") override these rules.
import { tagMentions } from '../world/geotag';

// A country named right after one of these is where it happened / the target.
const TARGET_BEFORE = /(?:^|\s)(?:in|on|at|across|into|inside|against|near|over|off|from|hits?|struck|strikes?|targets?|invades?|attacks?|bombs?|shells?)\s+(?:the\s+|northern\s+|southern\s+|eastern\s+|western\s+|central\s+)?$/i;

/**
 * Countries an event should count for.
 * @param title the headline
 * @param feedIso3 the country whose news feed carried it, if any
 */
export function attribute(title: string, feedIso3?: string): string[] {
  const mentions = tagMentions(title);
  if (mentions.length === 0) return feedIso3 ? [feedIso3] : [];

  const targets = mentions.filter((m) => TARGET_BEFORE.test(title.slice(Math.max(0, m.index - 24), m.index)));
  if (targets.length) return [...new Set(targets.map((m) => m.iso3))].slice(0, 2);

  const named = mentions.map((m) => m.iso3);
  if (feedIso3 && named.includes(feedIso3)) return [feedIso3];
  // Carried by one country's feed but only about others: count it for those.
  return named.slice(0, feedIso3 ? 2 : 3);
}
