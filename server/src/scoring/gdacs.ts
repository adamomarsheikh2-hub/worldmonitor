// GDACS (Global Disaster Alert and Coordination System — European Commission
// JRC and UN OCHA): official alerts for earthquakes, tropical cyclones, floods,
// volcanoes, droughts and wildfires, each with a country and a Green / Orange /
// Red impact level. Feeds the hazard channel. No key; terms page is a
// disclaimer only (no licence or rate limit stated) — credited as "GDACS".
//
// Green earthquakes and green wildfires are routine (small quakes, seasonal
// grass fires) and are not counted; other greens count as severity 1, Orange 2,
// Red 3. Droughts are slow, months-long and continent-wide (one Orange alert
// covers 28 European countries), so they count as severity 1 stories and do
// not set the official-alert reading.
import { BY_ISO3 } from '../world/countryIndex';
import { eventId, events, type EventRow } from './events';
import { clusterFor, textHash } from './cluster';

const API = 'https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH';
const EVERY_MS = 30 * 60 * 1000;
const TYPE_NAME: Record<string, string> = {
  EQ: 'Earthquake', TC: 'Tropical cyclone', FL: 'Flood', VO: 'Volcano', DR: 'Drought', WF: 'Wildfire',
};

export interface ActiveAlert {
  level: 'Green' | 'Orange' | 'Red';
  type: string;
  name: string;
  url: string | null;
  until: number;
}

const active = new Map<string, ActiveAlert>(); // iso3 → strongest current alert
let lastOk: number | null = null;
let lastError: string | null = null;

const RANK = { Green: 1, Orange: 2, Red: 3 } as const;

/** Strongest GDACS alert for a country that is current (ended within 3 days). */
export function activeAlert(iso3: string): ActiveAlert | null {
  const a = active.get(iso3);
  return a && Date.now() - a.until < 3 * 86400000 ? a : null;
}

export function gdacsStatus() {
  return { ok: lastOk != null && Date.now() - lastOk < 2 * EVERY_MS, lastOk, lastError, countriesWithAlerts: active.size };
}

interface Feature {
  geometry?: { type?: string };
  properties: {
    eventtype: string;
    eventid: number;
    episodeid?: number;
    name?: string;
    alertlevel?: string;
    iso3?: string;
    affectedcountries?: { iso3?: string }[];
    fromdate?: string;
    todate?: string;
    url?: { report?: string };
  };
}

async function fetchList(types: string, levels: string, fromDate: string): Promise<Feature[]> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 30000);
  try {
    const res = await fetch(`${API}?eventlist=${types}&alertlevel=${levels}&fromdate=${fromDate}`, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`http ${res.status}`);
    const j = (await res.json()) as { features?: Feature[] };
    return (j.features ?? []).filter((f) => f.geometry?.type === 'Point');
  } finally {
    clearTimeout(t);
  }
}

const utc = (s?: string) => (s ? Date.parse(s.endsWith('Z') ? s : `${s}Z`) : NaN);

async function refresh(): Promise<void> {
  const from = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
  try {
    const [major, greens] = await Promise.all([
      fetchList('EQ;TC;FL;VO;DR;WF', 'orange;red', from),
      fetchList('TC;FL;VO;DR', 'green', from),
    ]);
    const rows: EventRow[] = [];
    const next = new Map<string, ActiveAlert>();
    for (const f of [...major, ...greens]) {
      const p = f.properties;
      const level = (['Green', 'Orange', 'Red'] as const).find((l) => l.toLowerCase() === String(p.alertlevel).toLowerCase());
      if (!level) continue;
      const isos = [
        ...new Set([p.iso3, ...(p.affectedcountries ?? []).map((c) => c.iso3)].filter((x): x is string => !!x && !!BY_ISO3[x])),
      ];
      if (!isos.length) continue;
      const ts = utc(p.fromdate) || Date.now();
      const until = utc(p.todate) || ts;
      const title = `${TYPE_NAME[p.eventtype] ?? p.eventtype}: ${p.name ?? ''} — GDACS ${level} alert`;
      const url = p.url?.report ?? null;
      const cluster = clusterFor(title, ts);
      for (const iso3 of isos) {
        rows.push({
          // Alert level in the id: an escalation (Green → Orange) is a new event.
          id: eventId('gdacs', `${p.eventtype}${p.eventid}${level}`, iso3),
          ts,
          seen: Date.now(),
          iso3,
          source: 'GDACS',
          sourceType: 'gdacs',
          reliability: 1,
          channel: 'hazard',
          severity: (p.eventtype === 'DR' ? 1 : RANK[level]) as 1 | 2 | 3,
          clusterId: cluster,
          eventKey: `gdacs:${p.eventtype}${p.eventid}`,
          title,
          url,
          textHash: textHash(title),
          rule: `gdacs-${level.toLowerCase()}`,
          facts: null,
        });
        if (p.eventtype === 'DR') continue;
        const prev = next.get(iso3);
        if (!prev || RANK[level] > RANK[prev.level] || (RANK[level] === RANK[prev.level] && until > prev.until)) {
          next.set(iso3, { level, type: TYPE_NAME[p.eventtype] ?? p.eventtype, name: p.name ?? '', url, until });
        }
      }
    }
    active.clear();
    for (const [k, v] of next) active.set(k, v);
    await events().insert(rows);
    lastOk = Date.now();
    lastError = null;
  } catch (err) {
    lastError = (err as Error).message;
    console.error('[gdacs] refresh failed', lastError);
  }
}

export function startGdacs(): void {
  refresh();
  setInterval(refresh, EVERY_MS);
}
