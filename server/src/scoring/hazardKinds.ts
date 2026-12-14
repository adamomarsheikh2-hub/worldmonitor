// Hazard kinds used to group news reports of one disaster into one incident.
// Shared by the scorer (current incidents) and the events store (daily
// history), so today's reading and its history count incidents the same way.
export const HAZARD_KINDS: [string, RegExp][] = [
  ['quake', /earthquake|quake|tremor|aftershock|tsunami/i],
  ['flood', /flood|landslide|mudslide|dam burst/i],
  ['storm', /cyclone|hurricane|typhoon|storm|tornado|blizzard|avalanche/i],
  ['fire', /wildfire|bushfire|forest fire|fire/i],
  ['volcano', /volcan|eruption|erupts/i],
  ['blast', /explosi|blast|gas leak|chemical leak/i],
  ['disease', /epidemic|outbreak|cholera|ebola|mpox|dengue|pandemic|measles|virus|flu\b/i],
  ['transport', /derail|train crash|plane crash|air crash|capsize|sank|shipwreck|bus crash/i],
  ['collapse', /collapse|stampede|mine accident/i],
  ['heat', /drought|heatwave|heat wave|famine/i],
];

/** Kind of a hazard headline, or 'other' when none matches (not grouped). */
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
