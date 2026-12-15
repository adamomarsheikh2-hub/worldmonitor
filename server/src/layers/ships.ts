// Ships from AIS. The layer shows only what matters for security, not every
// merchant ship (the user asked for this on 2026-12-15):
//  - military vessels worldwide (AIS type 35, or a name with "WARSHIP"), and
//    coast-guard / law-enforcement vessels (type 55) of at least 30 m;
//  - every vessel inside an active conflict or war-risk zone (zones.ts).
// The store keeps everything fetched (the chokepoint counts use it); the
// filter is applied in shipsLayer().
// Three sources (terms and limits: docs/providers/ais.md):
//  - Digitraffic (Fintraffic, Finland): keyless, Baltic Sea only, CC BY 4.0.
//  - Open Waters AIS (openwaters.ts): keyless. Two pulls:
//     * REST area queries (complete, every 4 min): one box per chokepoint, for
//       the chokepoint traffic counts, plus the boxes of the active zones, plus
//       a name search for "WARSHIP".
//     * worldwide pass over its vessel vector tiles, filtered to types 35 and
//       55 (every 5 min while someone is looking at the ships layer, every
//       30 min otherwise).
//    Worldwide terrestrial AIS via AISHub (~1–5 min behind), Norway, Finland
//    and volunteer receivers. Optional OPENWATERS_AIS_TOKEN raises its limits.
//  - aisstream.io: global live stream, needs AISSTREAM_API_KEY. Shuts down on
//    2026-12-31; kept until then, not started after that date.
import { farInland, onLand } from './landmask';
import { CHOKEPOINTS } from './chokepoints';
import { owBoxes, owRestStats, pollOw, pollOwTiles, type OwShip } from './openwaters';
import { zoneOf, zoneStates } from './zones';
import { COUNTRY_LIST } from '../world/countryIndex';
import { idle, onWake, whileActive } from '../activity';

export type ShipKind = 'cargo' | 'tanker' | 'passenger' | 'military' | 'lawenf' | 'fishing' | 'other';
// cog / sogKn / heading are null when the AIS "not available" value was sent
// (360°, 102.3 kn, 511). heading is the true heading (bow direction). flag is
// ISO3 from the MMSI country code, '' when unknown.
export type ShipRow = [
  mmsi: number,
  lat: number,
  lon: number,
  cog: number | null,
  sogKn: number | null,
  name: string,
  kind: ShipKind,
  dest: string,
  heading: number | null,
  flag: string,
];

/** Coast-guard / law-enforcement vessels (type 55) outside the zones are shown from this length. */
const LAWENF_MIN_LEN_M = 30;
const ISO3_OF = new Map(COUNTRY_LIST.map((c) => [c.iso2, c.iso3]));

interface Ship {
  mmsi: number;
  lat: number;
  lon: number;
  cog: number | null;
  sog: number | null;
  heading: number | null;
  name: string;
  kind: ShipKind;
  dest: string;
  len: number | null;
  flag: string; // ISO2
  seen: number; // when the position was reported
  got: number; // when we last received it (a slow source re-sends old fixes)
  src: 'digitraffic' | 'aisstream' | 'openwaters';
  coarse: boolean; // position from a vector tile (snapped to its grid, see OwShip.coarse)
}

const ships = new Map<number, Ship>();
// Static data (name, type, destination) per MMSI; `at` = last time it was
// refreshed or used, so vessels gone for a day are evicted.
const meta = new Map<number, { name: string; kind: ShipKind; dest: string; len?: number | null; flag?: string; at: number }>();
const META_TTL_MS = 24 * 3600 * 1000;
let digitrafficAt: number | null = null;
let aisstreamAt: number | null = null;
let aisstreamState: 'off' | 'connecting' | 'live' | 'error' = 'off';
// aisstream.io is shut down from this instant (UTC).
const AISSTREAM_END = Date.UTC(2027, 0, 1);
let openwatersAt: number | null = null;
let openwatersState: 'connecting' | 'live' | 'partial' | 'error' = 'connecting';
let openwatersBoxes = { ok: 0, total: 0 };
let openwatersBusy = false;
let openwatersPauseUntil = 0;
// Worldwide tile pass.
const TILES_FAST_MS = 5 * 60 * 1000;
const TILES_IDLE_MS = 30 * 60 * 1000;
const DEMAND_MS = 15 * 60 * 1000;
let lastDemand = 0;
let tilesBusy = false;
let tilesAt: number | null = null;
let tilesStartedAt = 0;
let tilesPauseUntil = 0;
let tilesLast: { tiles: number; failed: number; mb: number; ms: number; ships: number } | null = null;

/** The ships route calls this so the worldwide pass runs often while someone is watching. */
export function shipsDemand(): void {
  lastDemand = Date.now();
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;

// AIS "not available" sentinels: course 360 (or more), speed 102.3 kn (1023 in
// tenths). Kept as null rather than drawn as real values.
const cogOf = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 360 ? v : null);
const sogOf = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 102.2 ? v : null);
const hdgOf = cogOf; // 511 = not available

// Navies that leave the type at 0 or 90 often broadcast "WARSHIP" plus a hull
// number (e.g. "WARSHIP 90", a US Navy ship off San Diego on 2026-12-15).
// "NAVY" is not used: it matches yachts such as "NAVY ROSE".
const WARSHIP_NAME = /\bWARSHIP\b/i;

export function kindOf(type: number | undefined, name = ''): ShipKind {
  if (type === 35 || WARSHIP_NAME.test(name)) return 'military';
  if (type == null) return 'other';
  if (type === 55) return 'lawenf';
  if (type === 30) return 'fishing';
  if (type >= 60 && type <= 69) return 'passenger';
  if (type >= 70 && type <= 79) return 'cargo';
  if (type >= 80 && type <= 89) return 'tanker';
  return 'other';
}

const DT_HEADERS = { 'Accept-Encoding': 'gzip', 'Digitraffic-User': 'worldmonitor' };

async function fetchJson(url: string, timeoutMs = 40000): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal, headers: DT_HEADERS });
    if (!res.ok) throw new Error(`http ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function refreshDigitrafficMeta(): Promise<void> {
  try {
    const list = (await fetchJson('https://meri.digitraffic.fi/api/ais/v1/vessels', 60000)) as {
      mmsi: number;
      name?: string;
      shipType?: number;
      destination?: string;
    }[];
    const now = Date.now();
    for (const v of list) {
      const name = (v.name ?? '').trim();
      meta.set(v.mmsi, { name, kind: kindOf(v.shipType, name), dest: (v.destination ?? '').trim(), at: now });
    }
  } catch (err) {
    console.warn('[layers] digitraffic vessels failed', (err as Error).message);
  }
}

async function refreshDigitraffic(): Promise<void> {
  try {
    const j = (await fetchJson('https://meri.digitraffic.fi/api/ais/v1/locations')) as {
      features: { mmsi: number; geometry: { coordinates: [number, number] }; properties: { sog: number; cog: number; heading?: number; timestampExternal: number } }[];
    };
    for (const f of j.features ?? []) {
      const [lon, lat] = f.geometry?.coordinates ?? [];
      if (typeof lat !== 'number' || typeof lon !== 'number') continue;
      const m = meta.get(f.mmsi);
      if (m) m.at = Date.now();
      ships.set(f.mmsi, {
        mmsi: f.mmsi,
        lat,
        lon,
        cog: cogOf(f.properties.cog),
        sog: sogOf(f.properties.sog),
        heading: hdgOf(f.properties.heading),
        name: m?.name ?? '',
        kind: m?.kind ?? 'other',
        dest: m?.dest ?? '',
        len: m?.len ?? null,
        flag: m?.flag ?? '',
        seen: f.properties.timestampExternal ?? Date.now(),
        got: Date.now(),
        src: 'digitraffic',
        coarse: false,
      });
    }
    digitrafficAt = Date.now();
  } catch (err) {
    console.warn('[layers] digitraffic locations failed', (err as Error).message);
  }
}

// ---- aisstream.io (optional, global) ------------------------------------------
function startAisstream(key: string): void {
  const WS = (globalThis as { WebSocket?: typeof WebSocket }).WebSocket;
  if (!WS) {
    console.warn('[layers] aisstream needs Node 22+ (global WebSocket)');
    aisstreamState = 'error';
    return;
  }
  const boxes = CHOKEPOINTS.map((c) => [
    [c.lat - 2.5, c.lon - 3],
    [c.lat + 2.5, c.lon + 3],
  ]);
  let retry = 5000;
  let paused = false;
  let current: WebSocket | null = null;
  // Liveness: a half-open socket never fires onclose, so with no message for
  // STALL_MS the stream is marked not live and the socket is replaced.
  const STALL_MS = 5 * 60 * 1000;
  let lastMsg = 0;
  setInterval(() => {
    if (paused || !current || !lastMsg || Date.now() - lastMsg < STALL_MS) return;
    console.warn(`[layers] aisstream silent for ${Math.round((Date.now() - lastMsg) / 60000)} min, reconnecting`);
    aisstreamState = 'connecting';
    lastMsg = 0;
    const stale = current;
    current = null;
    stale.onclose = null;
    stale.onmessage = null;
    try {
      stale.close();
    } catch {
      /* already closed */
    }
    connect();
  }, 60 * 1000);
  // Drop the stream while nobody is using the site (lets Railway sleep the app).
  setInterval(() => {
    if (idle() && current && !paused) {
      paused = true;
      aisstreamState = 'off';
      current.close();
    }
  }, 60 * 1000);
  onWake(() => {
    if (paused) {
      paused = false;
      connect();
    }
  });
  const connect = () => {
    aisstreamState = 'connecting';
    const ws = new WS('wss://stream.aisstream.io/v0/stream');
    current = ws;
    lastMsg = Date.now(); // the connect itself starts the liveness clock
    ws.onopen = () => {
      ws.send(JSON.stringify({ APIKey: key, BoundingBoxes: boxes, FilterMessageTypes: ['PositionReport', 'ShipStaticData'] }));
    };
    ws.onmessage = async (ev: MessageEvent) => {
      if (ws !== current) return;
      lastMsg = Date.now();
      try {
        const raw = typeof ev.data === 'string' ? ev.data : await (ev.data as Blob).text();
        const m = JSON.parse(raw) as {
          MessageType: string;
          MetaData?: { MMSI: number; ShipName?: string; latitude: number; longitude: number };
          Message?: {
            PositionReport?: { Cog: number; Sog: number; TrueHeading?: number };
            ShipStaticData?: { Type?: number; Destination?: string; Name?: string };
          };
        };
        const md = m.MetaData;
        if (!md) return;
        aisstreamState = 'live';
        retry = 5000;
        aisstreamAt = Date.now();
        if (m.MessageType === 'ShipStaticData') {
          const s = m.Message?.ShipStaticData;
          const nm = (s?.Name ?? md.ShipName ?? '').trim();
          const sm = { name: nm, kind: kindOf(s?.Type, nm), dest: (s?.Destination ?? '').trim() };
          meta.set(md.MMSI, { ...meta.get(md.MMSI), ...sm, at: Date.now() });
          const cur = ships.get(md.MMSI);
          if (cur) Object.assign(cur, sm);
          return;
        }
        const p = m.Message?.PositionReport;
        if (!p) return;
        const mm = meta.get(md.MMSI);
        if (mm) mm.at = Date.now();
        ships.set(md.MMSI, {
          mmsi: md.MMSI,
          lat: md.latitude,
          lon: md.longitude,
          cog: cogOf(p.Cog),
          sog: sogOf(p.Sog),
          heading: hdgOf(p.TrueHeading),
          name: mm?.name || (md.ShipName ?? '').trim(),
          kind: mm?.kind ?? kindOf(undefined, (md.ShipName ?? '').trim()),
          dest: mm?.dest ?? '',
          len: mm?.len ?? null,
          flag: mm?.flag ?? '',
          seen: Date.now(),
          got: Date.now(),
          src: 'aisstream',
          coarse: false,
        });
      } catch {
        /* ignore malformed message */
      }
    };
    ws.onerror = () => {
      if (ws !== current) return;
      aisstreamState = 'error';
    };
    ws.onclose = () => {
      if (ws !== current) return; // replaced by the liveness check
      current = null;
      if (paused) return;
      if (Date.now() >= AISSTREAM_END) {
        aisstreamState = 'off'; // service shut down: stop reconnecting
        return;
      }
      if (aisstreamState !== 'error') aisstreamState = 'connecting';
      setTimeout(connect, retry);
      retry = Math.min(retry * 2, 5 * 60 * 1000);
    };
  };
  connect();
}

// ---- Open Waters AIS (keyless, worldwide via AISHub) -----------------------------
function mergeOw(rows: OwShip[]): void {
  const now = Date.now();
  for (const r of rows) {
    const m = meta.get(r.mmsi);
    const name = r.name || m?.name || '';
    const dest = r.dest || m?.dest || '';
    const len = r.len ?? m?.len ?? null;
    const flag = r.flag || m?.flag || '';
    const k = r.type != null ? kindOf(r.type, name) : m && m.kind !== 'other' ? m.kind : kindOf(undefined, name);
    meta.set(r.mmsi, { name, kind: k, dest, len, flag, at: now });
    const cur = ships.get(r.mmsi);
    // Never replace a fresher fix from another source (Digitraffic, aisstream).
    // A tile's age is in whole seconds, so the same fix read from a tile can
    // look up to a second newer than the exact one from an area query: keep
    // the exact position unless the tile's fix is clearly newer.
    const sameFixCoarser = cur && r.coarse && !cur.coarse && r.seen - cur.seen < 5000;
    if (cur && (cur.seen >= r.seen || sameFixCoarser)) {
      if (!cur.name) cur.name = name;
      if (cur.kind === 'other') cur.kind = k;
      if (!cur.dest) cur.dest = dest;
      if (cur.len == null) cur.len = len;
      if (!cur.flag) cur.flag = flag;
      if (cur.src === 'openwaters') cur.got = now;
      continue;
    }
    ships.set(r.mmsi, {
      mmsi: r.mmsi,
      lat: r.lat,
      lon: r.lon,
      cog: cogOf(r.cog),
      sog: sogOf(r.sog),
      heading: hdgOf(r.heading),
      name,
      kind: k,
      dest,
      len,
      flag,
      seen: r.seen,
      got: now,
      src: 'openwaters',
      coarse: !!r.coarse,
    });
  }
}

async function refreshOpenWaters(): Promise<void> {
  if (openwatersBusy || Date.now() < openwatersPauseUntil) return;
  openwatersBusy = true;
  try {
    // Chokepoint boxes (traffic counts) + the boxes of the zones shown now.
    const boxes = [
      ...owBoxes(),
      ...zoneStates()
        .filter((z) => z.active)
        .flatMap((z) => z.boxes.map((bbox, i) => ({ id: `${z.id}#${i}`, bbox }))),
    ];
    const r = await pollOw(boxes, ['WARSHIP'], mergeOw);
    openwatersBoxes = { ok: r.ok, total: r.total };
    if (r.ok > 0) openwatersAt = Date.now();
    openwatersState = r.ok === r.total ? 'live' : r.ok > 0 ? 'partial' : 'error';
    if (r.retryAfterMs) openwatersPauseUntil = Date.now() + Math.max(r.retryAfterMs, 60 * 1000);
    if (r.lastError) console.warn(`[layers] openwaters ${r.ok}/${r.total} boxes, last error ${r.lastError}`);
  } catch (err) {
    openwatersState = 'error';
    console.warn('[layers] openwaters failed', (err as Error).message);
  } finally {
    openwatersBusy = false;
  }
}

async function refreshOwTiles(): Promise<void> {
  const now = Date.now();
  if (tilesBusy || now < tilesPauseUntil) return;
  const every = now - lastDemand < DEMAND_MS ? TILES_FAST_MS : TILES_IDLE_MS;
  if (tilesStartedAt && now - tilesStartedAt < every) return;
  tilesBusy = true;
  tilesStartedAt = now;
  const seen = new Set<number>();
  try {
    const r = await pollOwTiles((rows) => {
      mergeOw(rows);
      for (const s of rows) seen.add(s.mmsi);
    });
    tilesLast = { tiles: r.tiles, failed: r.failed, mb: Math.round(r.bytes / 1e5) / 10, ms: Date.now() - now, ships: seen.size };
    if (r.tiles > 0) tilesAt = Date.now();
    if (r.retryAfterMs) tilesPauseUntil = Date.now() + Math.max(r.retryAfterMs, 60 * 1000);
    if (r.lastError) console.warn(`[layers] openwaters tiles ${r.tiles} ok, ${r.failed} failed, last error ${r.lastError}`);
  } catch (err) {
    console.warn('[layers] openwaters tiles failed', (err as Error).message);
  } finally {
    tilesBusy = false;
  }
}

function prune(): void {
  // Dropped when not received for 45 min (a slow worldwide pass re-sends a
  // ship's fix each time), or when the fix itself is over 75 min old.
  const now = Date.now();
  for (const [k, s] of ships) if (s.got < now - 45 * 60 * 1000 || s.seen < now - 75 * 60 * 1000) ships.delete(k);
  const metaCut = Date.now() - META_TTL_MS;
  for (const [k, m] of meta) if (m.at < metaCut && !ships.has(k)) meta.delete(k);
}

export function startShips(): void {
  refreshDigitrafficMeta().then(refreshDigitraffic);
  whileActive(refreshDigitraffic, 3 * 60 * 1000);
  whileActive(refreshDigitrafficMeta, 6 * 3600 * 1000);
  onWake(refreshDigitraffic);
  setInterval(prune, 5 * 60 * 1000);
  // A full pass is ~24 requests 4 s apart (~95 s); every 4 min keeps it gentle.
  setTimeout(refreshOpenWaters, 5000);
  whileActive(refreshOpenWaters, 4 * 60 * 1000);
  // Worldwide pass: checked every minute, runs when due (see refreshOwTiles).
  setTimeout(refreshOwTiles, 15 * 1000);
  whileActive(refreshOwTiles, 60 * 1000);
  const key = process.env.AISSTREAM_API_KEY;
  if (key && Date.now() < AISSTREAM_END) startAisstream(key);
}

/** What the layer shows: military and larger coast-guard vessels anywhere, everything in an active zone. */
const worldwide = (s: Ship) => s.kind === 'military' || (s.kind === 'lawenf' && (s.len ?? 0) >= LAWENF_MIN_LEN_M);

// Vessels in port are left out: the layer is about ships passing through, and
// docks are too small for any coastline we draw, so they would sit on land.
// A vessel counts as in port when it is stopped (or sends no speed) on the
// land side of the 1:10m coastline. Ships at anchor offshore and ships moving
// on rivers and canals stay. Military vessels stay in port too (a naval base
// is worth seeing) unless they lie well inland, on a river or lake.
const MOORED_KN = 0.5;
const MIL_INLAND_KM = 5;
// A tile position is snapped to a grid, up to ~450 m off, so it must be at
// least this far inside the coastline before it counts as on land.
const COARSE_KM = 0.5;
const portCache = new WeakMap<Ship, { lat: number; lon: number; sog: number | null; kind: ShipKind; in: boolean }>();
function inPort(s: Ship): boolean {
  if (s.sog != null && s.sog >= MOORED_KN) return false;
  const c = portCache.get(s);
  if (c && c.lat === s.lat && c.lon === s.lon && c.sog === s.sog && c.kind === s.kind) return c.in;
  const v = s.kind === 'military' ? farInland(s.lat, s.lon, MIL_INLAND_KM) : s.coarse ? farInland(s.lat, s.lon, COARSE_KM) : onLand(s.lat, s.lon);
  portCache.set(s, { lat: s.lat, lon: s.lon, sog: s.sog, kind: s.kind, in: v });
  return v;
}

export function shipsLayer() {
  const zs = zoneStates();
  const active = zs.filter((z) => z.active);
  const perZone = new Map<string, number>();
  const items: ShipRow[] = [];
  let military = 0;
  let lawenf = 0;
  let port = 0;
  for (const s of ships.values()) {
    const zone = zoneOf(s.lat, s.lon, active);
    if (!zone && !worldwide(s)) continue;
    if (inPort(s)) {
      port++;
      continue;
    }
    if (zone) perZone.set(zone, (perZone.get(zone) ?? 0) + 1);
    if (s.kind === 'military') military++;
    else if (s.kind === 'lawenf') lawenf++;
    items.push([
      s.mmsi,
      r3(s.lat),
      r3(s.lon),
      s.cog == null ? null : Math.round(s.cog),
      s.sog == null ? null : Math.round(s.sog * 10) / 10,
      s.name,
      s.kind,
      s.dest,
      s.heading == null ? null : Math.round(s.heading),
      ISO3_OF.get(s.flag) ?? '',
    ]);
  }
  // Not live when the last good pass is older than three poll intervals.
  const owFresh = openwatersAt != null && Date.now() - openwatersAt < 15 * 60 * 1000;
  const ow = owFresh ? openwatersState : openwatersAt == null ? openwatersState : 'stale';
  const aisLive = aisstreamState === 'live' && Date.now() < AISSTREAM_END;
  return {
    items,
    updatedAt: Math.max(digitrafficAt ?? 0, aisstreamAt ?? 0, openwatersAt ?? 0) || null,
    zones: zs.map((z) => ({ id: z.id, name: z.name, nameDe: z.nameDe, risk: z.risk, always: z.always, active: z.active, ships: perZone.get(z.id) ?? 0 })),
    counts: { tracked: ships.size, shown: items.length, military, lawenf, inPort: port },
    sources: {
      digitraffic: digitrafficAt,
      openwaters: ow,
      openwatersAt,
      openwatersBoxes,
      openwatersTilesAt: tilesAt,
      openwatersTiles: tilesLast,
      openwatersRest: { ...owRestStats, mb: Math.round(owRestStats.bytes / 1e5) / 10 },
      aisstream: process.env.AISSTREAM_API_KEY && Date.now() < AISSTREAM_END ? aisstreamState : 'off',
    },
    // true = chokepoint coverage beyond the Baltic is live (Open Waters or aisstream).
    global:
      aisLive ||
      (owFresh && (openwatersState === 'live' || openwatersState === 'partial')) ||
      (tilesAt != null && Date.now() - tilesAt < 2 * TILES_IDLE_MS),
  };
}

/** Ships within ~radiusKm of a point (for chokepoint traffic counts). */
export function shipsNear(lat: number, lon: number, radiusDeg = 2.5): number {
  let n = 0;
  for (const s of ships.values()) if (Math.abs(s.lat - lat) < radiusDeg && Math.abs(s.lon - lon) < radiusDeg * 1.4) n++;
  return n;
}
