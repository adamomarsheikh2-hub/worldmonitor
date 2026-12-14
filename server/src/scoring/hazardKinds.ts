// Hazard kinds used to group news reports of one disaster into one incident.
// Shared by the scorer (current incidents) and the events store (daily
// history), so today's reading and its history count incidents the same way.
// First match wins, so specific accidents come before the generic fire/blast
// kinds ("mine explosion" is a mine accident, "helicopter crash and fire" a crash).
// Plain regex syntax only: hazardKindSql runs the same patterns in Postgres.
export const HAZARD_KINDS: [string, RegExp][] = [
  ['quake', /earthquake|quake|tremor|aftershock|tsunami/i],
  ['flood', /flood|landslide|mudslide|dam burst/i],
  ['storm', /cyclone|hurricane|typhoon|storm|tornado|blizzard|avalanche/i],
  ['volcano', /volcan|eruption|erupts/i],
  ['aviation', /(helicopter|chopper|plane|aircraft|airplane|jet|airliner|air|flight)s? (crash|crashes|crashed|went down|goes down)|crash-land|plane crash|air crash/i],
  ['boat', /capsiz|ferry|shipwreck|boat (sank|sinks|accident|disaster)|vessel (sank|sinks)|ship (sank|sinks)|sank|sinking/i],
  ['building', /building collapse|collapsed building|roof collapse|bridge collapse|(building|bridge|roof|structure|hotel|church|school|tower|block) (collapses|collapsed)/i],
  ['mine', /\bminers?\b|\bmines? (collapse|accident|blast|explosion|fire|flood|disaster)|coal mine|gold mine|quarry|trapped/i],
  ['stampede', /stampede|crush at|crowd crush/i],
  ['fire', /wildfire|bushfire|forest fire|fire|blaze|inferno/i],
  ['blast', /explosi|blast|gas leak|chemical leak/i],
  ['disease', /epidemic|outbreak|cholera|ebola|mpox|dengue|pandemic|measles|virus|flu\b/i],
  ['transport', /derail|train crash|bus crash|road crash|road accident|bus accident|collision|crash/i],
  ['collapse', /collapse|mine accident/i],
  ['heat', /drought|heatwave|heat wave|famine/i],
];

/** Kind of a hazard headline, or 'other' when none matches (the scorer groups those by event label or shared words). */
export const hazardKind = (title: string): string => HAZARD_KINDS.find(([, re]) => re.test(title))?.[0] ?? 'other';

/** The same mapping as a Postgres CASE over `col` ('other' when none match). */
export function hazardKindSql(col: string): string {
  const arms = HAZARD_KINDS.map(([k, re]) => `WHEN ${col} ~* '${re.source.replace(/\\b/g, '\\y').replace(/'/g, "''")}' THEN '${k}'`);
  return `CASE ${arms.join(' ')} ELSE 'other' END`;
}

/**
 * History grouping key for one stored row: news-reported hazards of a known
 * kind collapse to one story per country, kind and day (an incident active
 * that day); everything else keeps its event or cluster id.
 */
export function historyKey(r: { iso3: string; channel: string; sourceType: string; title: string; eventKey: string | null; clusterId: string; ts: number }): string {
  if (r.channel === 'hazard' && r.sourceType !== 'gdacs') {
    const k = hazardKind(r.title);
    if (k !== 'other') return `${r.iso3}|hz:${k}:${new Date(r.ts).toISOString().slice(0, 10)}`;
  }
  return `${r.iso3}|${r.eventKey ?? r.clusterId}`;
}
