// Story de-duplication helpers shared by the headline feed (ingest.ts) and the
// country news pulse (world/threat.ts). Two items are the same story when their
// canonical URLs match or their normalised titles overlap strongly: wire tails
// ("By Reuters") and stop words dropped, light stemming ("Colombian" ~
// "Colombia", "kills" ~ "killed"), and a shared casualty/amount figure (allowing
// an updated count, 61 vs 62) plus two more shared words counts as one event.
const STOP = new Set(
  'the a an and or of to in on at for from with by as is are was were be after over amid into its it this that than new says said say will has have how why what who least more than'.split(' '),
);
const WIRE_TAIL = /\s*(?:[-–—|:]\s*)?(?:by\s+)?(?:reuters|afp|ap|associated press|bloomberg|dpa|xinhua)\s*$/i;
const stem = (w: string) => (w.length > 4 ? w.replace(/(?:ians|ian|ese|ing|ed|es|ia|s)$/, '') : w);
export function titleTokens(title: string): Set<string> {
  const t = title.toLowerCase().replace(WIRE_TAIL, '').replace(/[’']s\b/g, '');
  return new Set(
    t
      .split(/[^\p{L}\p{N}$%]+/u)
      .filter((w) => w && (/\d/.test(w) || (w.length > 2 && !STOP.has(w))))
      .map(stem),
  );
}
export function canonicalUrl(url?: string): string {
  if (!url) return '';
  try {
    const u = new URL(url);
    if (u.hostname === 'news.google.com') return url; // opaque per-article id
    // Drop tracking parameters only; others (?id=, ?p=) can identify the article.
    const keep = [...u.searchParams.entries()]
      .filter(([k]) => !/^(utm_|fbclid$|gclid$|ocid$|cmpid$|cmp$|ref$|ref_src$|src$|smid$|mc_|at_|taid$|guccounter$|ito$)/i.test(k))
      .sort(([a], [b]) => a.localeCompare(b));
    const qs = keep.length ? `?${new URLSearchParams(keep).toString()}` : '';
    return `${u.hostname.toLowerCase().replace(/^www\./, '')}${u.pathname.replace(/\/+$/, '')}${qs}`;
  } catch {
    return url;
  }
}
const num = (w: string) => (/^\d[\d.,]*$/.test(w) ? Number(w.replace(/,/g, '')) : NaN);
/** Same figure, allowing for an updated count ("kills 61" / "kills at least 62"). */
const nearSame = (x: number, y: number) => x === y || (x >= 10 && y >= 10 && Math.abs(x - y) / Math.max(x, y) <= 0.15);
export function sameStory(a: Set<string>, b: Set<string>): boolean {
  const numsA = [...a].map(num).filter(Number.isFinite);
  const numsB = [...b].map(num).filter(Number.isFinite);
  const sharedNum = numsA.some((x) => numsB.some((y) => nearSame(x, y)));
  let overlap = sharedNum && !numsA.some((x) => numsB.includes(x)) ? 1 : 0; // near-equal figures count as one shared word
  for (const w of a) if (b.has(w)) overlap += 1;
  if (overlap < 3) return false;
  // Different figures ("13 killed" vs "5 killed") are different stories.
  if (numsA.length && numsB.length && !sharedNum) return false;
  // A shared figure plus two more shared words ("13", "kill", "Colombia") is the same event.
  if (sharedNum && numsA.some((x) => x >= 2 && x < 1900 && numsB.some((y) => nearSame(x, y)))) return true;
  const union = a.size + b.size - overlap;
  return overlap / Math.min(a.size, b.size) >= 0.7 || overlap / union >= 0.5;
}
export const AGGREGATOR = /investing\.com|marketscreener|(?<![a-z])msn(?![a-z])|yahoo|devdiscourse|head ?topics|latestly|newsnow|biztoc|menafn|newsbreak|flipboard|inkl|ground\.news|tradingview|benzinga|zawya/i;

/** Syndicated copy: an aggregator site, or a wire story re-posted "By Reuters". */
export function isAggregated(source: string, title: string): boolean {
  return AGGREGATOR.test(source) || /by (?:reuters|afp|ap|bloomberg)\s*$/i.test(title);
}
