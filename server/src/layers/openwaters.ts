// Open Waters AIS (https://openwaters.io/ais/) — replacement for aisstream.io,
// which shuts down on 2026-12-31. See docs/providers/ais.md for terms and limits.
//
// Polls the keyless REST endpoint GET /v1/vessels once per box (chokepoints and
// the conflict zones in zones.ts), plus a worldwide pass over the vessel tiles
// filtered to military and law-enforcement ship types. Open
// Waters relays Norway (Kystverket/BarentsWatch), Finland (Digitraffic),
// volunteer receivers and worldwide terrestrial AIS via AISHub (~1–5 min behind).
// Anonymous limits: 100 sq° per query, 20 area queries/min, 120 HTTP req/min per
// address. An optional personal token (OPENWATERS_AIS_TOKEN) raises them to
// 400 sq° and 60 queries/min. Commercial use needs a paid plan or contributor
// status — see the doc.
import { CHOKEPOINTS } from './chokepoints';
import { decodePoints } from './mvt';

export interface OwShip {
  mmsi: number;
  lat: number;
  lon: number;
  cog: number | null;
  sog: number | null;
  heading: number | null; // true heading, degrees; null when not sent (AIS 511)
  name: string;
  type: number | undefined;
  len: number | null; // metres
  flag: string; // ISO 3166 alpha-2 from the MMSI, '' when unknown
  dest: string;
  seen: number;
  source: string; // upstream: aishub, barentswatch, digitraffic, udp, station, aisstream …
  /**
   * Position snapped to a vector tile's grid: 1/4096 of the tile, so up to
   * ~0.5 km off on a zoom-3 tile (checked 2026-12-15 against the area query
   * for the same MMSIs: z3 ±450 m, z5 ±90 m, z7 ±20 m, z9 ±5 m).
   */
  coarse?: boolean;
}

interface OwFeature {
  geometry?: { coordinates?: [number, number] };
  properties?: {
    mmsi?: number;
    kind?: string;
    name?: string;
    type?: number;
    cog?: number;
    sog?: number;
    heading?: number;
    length?: number;
    flag?: string;
    destination?: string;
    seen?: string;
    source?: string;
  };
}

const BASE = 'https://ais.openwaters.io/v1/vessels';
// Half-size of each box: 5° × 7° = 35 sq°, inside the anonymous 100 sq° cap and
// matching shipsNear()'s 2.5° / 3.5° window.
const HALF_LAT = 2.5;
const HALF_LON = 3.5;
const GAP_MS = 4000; // between box requests: 15/min max, under the 20/min anonymous cap

export const OW_ATTRIBUTION = 'Open Waters AIS (https://openwaters.io/ais/); AISHub contributors (https://www.aishub.net)';

/** User-Agent per https://openwaters.io/api/user-agent/ (app/version + URL or email). */
export function owUserAgent(): string {
  const contact =
    process.env.AIS_CONTACT || (process.env.RAILWAY_PUBLIC_DOMAIN ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}` : '');
  return contact ? `worldmonitor/1.0 (${contact})` : 'worldmonitor/1.0';
}

export type OwBox = { id: string; bbox: [number, number, number, number] };

/** One box per chokepoint, for the chokepoint traffic counts. */
export function owBoxes(): OwBox[] {
  return CHOKEPOINTS.map((c) => ({
    id: c.id,
    bbox: [
      Math.max(-90, c.lat - HALF_LAT),
      Math.max(-180, c.lon - HALF_LON),
      Math.min(90, c.lat + HALF_LAT),
      Math.min(180, c.lon + HALF_LON),
    ] as [number, number, number, number],
  }));
}

export class RateLimited extends Error {
  constructor(public retryAfterMs: number) {
    super(`http 429 (retry after ${Math.round(retryAfterMs / 1000)} s)`);
  }
}

/** Area and search queries answered since start, and their decoded size (reported in the ships layer's sources). */
export const owRestStats = { requests: 0, bytes: 0 };

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** One box. Throws on network/HTTP errors (RateLimited for 429). */
export function fetchOwBox(bbox: [number, number, number, number], timeoutMs = 30000): Promise<OwShip[]> {
  return fetchOw(`bbox=${bbox.map((n) => n.toFixed(2)).join(',')}&max_age=30m`, timeoutMs);
}

/**
 * Name search: name prefix, most recently heard first, at most SEARCH_CAP
 * results. The API has no paging (no cursor or offset), so pollOw narrows a
 * full answer with longer prefixes instead.
 */
export const SEARCH_CAP = 50;
export function fetchOwSearch(q: string, timeoutMs = 30000): Promise<OwShip[]> {
  return fetchOw(`q=${encodeURIComponent(q)}&max_age=30m`, timeoutMs);
}

async function fetchOw(query: string, timeoutMs: number): Promise<OwShip[]> {
  const url = `${BASE}?${query}`;
  const headers: Record<string, string> = { 'User-Agent': owUserAgent(), Accept: 'application/geo+json' };
  const token = process.env.OPENWATERS_AIS_TOKEN;
  if (token) headers.Authorization = `Bearer ${token}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal, headers });
    if (res.status === 429) {
      // Retry-After is either seconds or an HTTP date.
      const h = res.headers.get('retry-after') ?? '';
      const secs = Number(h);
      const until = Date.parse(h);
      const ms = Number.isFinite(secs) && secs > 0 ? secs * 1000 : Number.isFinite(until) ? until - Date.now() : 0;
      throw new RateLimited(Math.max(ms, 60_000));
    }
    if (!res.ok) throw new Error(`http ${res.status}`);
    const text = await res.text();
    owRestStats.requests++;
    owRestStats.bytes += Buffer.byteLength(text); // decoded; gzip on the wire is ~5× smaller
    const j = JSON.parse(text) as { features?: OwFeature[] };
    const out: OwShip[] = [];
    for (const f of j.features ?? []) {
      const p = f.properties;
      const [lon, lat] = f.geometry?.coordinates ?? [];
      if (!p || p.kind !== 'vessel' || typeof p.mmsi !== 'number') continue;
      if (typeof lat !== 'number' || typeof lon !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;
      const seen = p.seen ? Date.parse(p.seen) : NaN;
      out.push({
        mmsi: p.mmsi,
        lat,
        lon,
        cog: num(p.cog),
        sog: num(p.sog),
        heading: num(p.heading),
        name: (p.name ?? '').trim(),
        type: p.type,
        len: num(p.length),
        flag: typeof p.flag === 'string' ? p.flag : '',
        dest: (p.destination ?? '').trim(),
        seen: Number.isFinite(seen) ? seen : Date.now(),
        source: p.source ?? 'openwaters',
      });
    }
    return out;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Polls every box once, spaced GAP_MS apart, then each name search in
 * `searches`. Calls onShips per answer. Returns how many requests answered.
 * Stops early on 429 and reports the wait.
 */
export async function pollOw(
  boxes: OwBox[],
  searches: string[],
  onShips: (rows: OwShip[]) => void,
): Promise<{ ok: number; total: number; retryAfterMs: number | null; lastError: string | null }> {
  type Job = { id: string; run: () => Promise<OwShip[]>; q?: string };
  const search = (q: string): Job => ({ id: `q=${q}`, q, run: () => fetchOwSearch(q) });
  const jobs: Job[] = [...boxes.map((b) => ({ id: b.id, run: () => fetchOwBox(b.bbox) })), ...searches.map(search)];
  let ok = 0;
  let lastError: string | null = null;
  for (let i = 0; i < jobs.length; i++) {
    if (i > 0) await new Promise((r) => setTimeout(r, GAP_MS));
    try {
      const rows = await jobs[i].run();
      onShips(rows);
      // A search that hit the cap may have dropped matches: ask again with one
      // more character (a space then each digit, the usual "WARSHIP 123" form),
      // once only, so a crowded name cannot multiply the requests.
      const q = jobs[i].q;
      if (q && rows.length >= SEARCH_CAP && !/ \d$/.test(q)) {
        console.warn(`[layers] openwaters search "${q}" hit the ${SEARCH_CAP} cap, narrowing by hull number`);
        for (let d = 0; d <= 9; d++) jobs.push(search(`${q} ${d}`));
      }
      ok++;
    } catch (err) {
      if (err instanceof RateLimited) return { ok, total: jobs.length, retryAfterMs: err.retryAfterMs, lastError: err.message };
      lastError = `${jobs[i].id}: ${(err as Error).message}`;
    }
  }
  return { ok, total: jobs.length, retryAfterMs: null, lastError };
}

// ---- Worldwide pass over the vessel vector tiles ---------------------------------
// /v1/vessels/tiles/{z}/{x}/{y} has its own budget (600 tiles/min per address,
// apart from the 120/min HTTP and 20/min area limits) and is meant for map
// clients that reload it on a timer. The tiles take the same `type` filter as
// /v1/vessels, so the pass asks only for military (35) and law-enforcement (55)
// vessels: everything else is shown only inside the conflict zones, which the
// area queries cover in full. A low-zoom tile is thinned where ships are dense,
// so a tile with at least SPLIT_AT vessels is replaced by its four children,
// down to MAX_Z (naval bases can hold dozens of warships).
// Measured 2026-12-15: unfiltered (split 200, max z11) ~1,450 tiles, ~25 MB,
// ~33,500 vessels per pass; filtered to 35,55 (split 40, max z8) 172 tiles,
// 0.4 MB, 417 vessels heard in the last 30 min, 53 s.
const TILE_BASE = 'https://ais.openwaters.io/v1/vessels/tiles';
export const OW_TILE_FILTER = 'type=35,55';
const START_Z = 3; // 64 tiles cover the world
export const OW_TILE_SPLIT_AT = 40;
export const OW_TILE_MAX_Z = 8;
const TILE_GAP_MS = 250; // ≤240 tiles/min, 40% of the 600/min cap; a pass takes ~1 min
const TILE_MAX_AGE_S = 30 * 60; // same window as the area queries (max_age=30m)

async function fetchTile(z: number, x: number, y: number): Promise<{ ships: OwShip[]; vessels: number; bytes: number }> {
  const headers: Record<string, string> = { 'User-Agent': owUserAgent(), Accept: 'application/vnd.mapbox-vector-tile' };
  const token = process.env.OPENWATERS_AIS_TOKEN;
  if (token) headers.Authorization = `Bearer ${token}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);
  try {
    const res = await fetch(`${TILE_BASE}/${z}/${x}/${y}?${OW_TILE_FILTER}`, { signal: controller.signal, headers });
    if (res.status === 429) {
      const secs = Number(res.headers.get('retry-after'));
      await res.body?.cancel().catch(() => {});
      throw new RateLimited(Math.max(Number.isFinite(secs) ? secs * 1000 : 0, 60_000));
    }
    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      throw new Error(`http ${res.status}`);
    }
    const bytes = new Uint8Array(await res.arrayBuffer());
    const now = Date.now();
    const ships: OwShip[] = [];
    let vessels = 0;
    for (const pt of decodePoints(bytes, z, x, y)) {
      const p = pt.props;
      if (p.kind !== 'vessel' || typeof p.mmsi !== 'number') continue;
      vessels++;
      const age = typeof p.age_s === 'number' ? p.age_s : Infinity;
      if (age > TILE_MAX_AGE_S) continue;
      if (!Number.isFinite(pt.lat) || !Number.isFinite(pt.lon) || Math.abs(pt.lat) > 90) continue;
      ships.push({
        mmsi: p.mmsi,
        lat: pt.lat,
        lon: pt.lon,
        cog: num(p.cog),
        sog: num(p.sog),
        // Tiles carry both `heading` (true heading, only when sent) and `hdg`
        // (heading, else course over ground even when stopped). We take the
        // true heading; ships.ts / the client fall back to course only while
        // the ship is moving (checked 2026-12-15 on tile 6/32/21).
        heading: num(p.heading),
        name: typeof p.name === 'string' ? p.name.trim() : '',
        type: typeof p.type === 'number' ? p.type : undefined,
        len: num(p.length),
        flag: typeof p.flag === 'string' ? p.flag : '',
        dest: '',
        seen: now - age * 1000,
        source: typeof p.source === 'string' ? p.source : 'openwaters',
        coarse: true,
      });
    }
    return { ships, vessels, bytes: bytes.length };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * One worldwide pass over the vessel tiles, splitting dense tiles. Calls
 * onShips per tile. Stops early on 429 and reports the wait.
 */
export async function pollOwTiles(onShips: (rows: OwShip[]) => void): Promise<{
  tiles: number;
  failed: number;
  bytes: number;
  retryAfterMs: number | null;
  lastError: string | null;
}> {
  const queue: [number, number, number][] = [];
  const n = 2 ** START_Z;
  for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) queue.push([START_Z, x, y]);
  let tiles = 0;
  let failed = 0;
  let bytes = 0;
  let lastError: string | null = null;
  while (queue.length) {
    const [z, x, y] = queue.shift()!;
    if (tiles + failed > 0) await new Promise((r) => setTimeout(r, TILE_GAP_MS));
    try {
      const t = await fetchTile(z, x, y);
      tiles++;
      bytes += t.bytes;
      onShips(t.ships);
      if (t.vessels >= OW_TILE_SPLIT_AT && z < OW_TILE_MAX_Z)
        for (const [dx, dy] of [
          [0, 0],
          [1, 0],
          [0, 1],
          [1, 1],
        ])
          queue.push([z + 1, 2 * x + dx, 2 * y + dy]);
    } catch (err) {
      if (err instanceof RateLimited) return { tiles, failed, bytes, retryAfterMs: err.retryAfterMs, lastError: err.message };
      failed++;
      lastError = `${z}/${x}/${y}: ${(err as Error).message}`;
    }
  }
  return { tiles, failed, bytes, retryAfterMs: null, lastError };
}
