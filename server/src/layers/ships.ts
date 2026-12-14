// Ships from AIS. Two sources:
//  - Digitraffic (Finnish Transport Infrastructure Agency): keyless, Baltic Sea only.
//  - aisstream.io: global, needs a free key (AISSTREAM_API_KEY). Subscribed to
//    boxes around the strategic chokepoints so traffic there is visible.
import { CHOKEPOINTS } from './chokepoints';
import { idle, onWake, whileActive } from '../activity';

export type ShipKind = 'cargo' | 'tanker' | 'passenger' | 'military' | 'fishing' | 'other';
// cog / sogKn are null when the AIS "not available" value was sent (360°, 102.3 kn).
export type ShipRow = [mmsi: number, lat: number, lon: number, cog: number | null, sogKn: number | null, name: string, kind: ShipKind, dest: string];

interface Ship {
  mmsi: number;
  lat: number;
  lon: number;
  cog: number | null;
  sog: number | null;
  name: string;
  kind: ShipKind;
  dest: string;
  seen: number;
  src: 'digitraffic' | 'aisstream';
}

const ships = new Map<number, Ship>();
// Static data (name, type, destination) per MMSI; `at` = last time it was
// refreshed or used, so vessels gone for a day are evicted.
const meta = new Map<number, { name: string; kind: ShipKind; dest: string; at: number }>();
const META_TTL_MS = 24 * 3600 * 1000;
let digitrafficAt: number | null = null;
let aisstreamAt: number | null = null;
let aisstreamState: 'off' | 'connecting' | 'live' | 'error' = 'off';

const r3 = (n: number) => Math.round(n * 1000) / 1000;

// AIS "not available" sentinels: course 360 (or more), speed 102.3 kn (1023 in
// tenths). Kept as null rather than drawn as real values.
const cogOf = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 360 ? v : null);
const sogOf = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 102.2 ? v : null);

export function kindOf(type: number | undefined): ShipKind {
  if (type == null) return 'other';
  if (type === 35) return 'military';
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
    for (const v of list) meta.set(v.mmsi, { name: (v.name ?? '').trim(), kind: kindOf(v.shipType), dest: (v.destination ?? '').trim(), at: now });
  } catch (err) {
    console.warn('[layers] digitraffic vessels failed', (err as Error).message);
  }
}

async function refreshDigitraffic(): Promise<void> {
  try {
    const j = (await fetchJson('https://meri.digitraffic.fi/api/ais/v1/locations')) as {
      features: { mmsi: number; geometry: { coordinates: [number, number] }; properties: { sog: number; cog: number; timestampExternal: number } }[];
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
        name: m?.name ?? '',
        kind: m?.kind ?? 'other',
        dest: m?.dest ?? '',
        seen: f.properties.timestampExternal ?? Date.now(),
        src: 'digitraffic',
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
            PositionReport?: { Cog: number; Sog: number };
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
          const sm = { name: (s?.Name ?? md.ShipName ?? '').trim(), kind: kindOf(s?.Type), dest: (s?.Destination ?? '').trim() };
          meta.set(md.MMSI, { ...sm, at: Date.now() });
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
          name: mm?.name || (md.ShipName ?? '').trim(),
          kind: mm?.kind ?? 'other',
          dest: mm?.dest ?? '',
          seen: Date.now(),
          src: 'aisstream',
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
      if (aisstreamState !== 'error') aisstreamState = 'connecting';
      setTimeout(connect, retry);
      retry = Math.min(retry * 2, 5 * 60 * 1000);
    };
  };
  connect();
}

function prune(): void {
  const cutoff = Date.now() - 45 * 60 * 1000;
  for (const [k, s] of ships) if (s.seen < cutoff) ships.delete(k);
  const metaCut = Date.now() - META_TTL_MS;
  for (const [k, m] of meta) if (m.at < metaCut && !ships.has(k)) meta.delete(k);
}

export function startShips(): void {
  refreshDigitrafficMeta().then(refreshDigitraffic);
  whileActive(refreshDigitraffic, 3 * 60 * 1000);
  whileActive(refreshDigitrafficMeta, 6 * 3600 * 1000);
  onWake(refreshDigitraffic);
  setInterval(prune, 5 * 60 * 1000);
  const key = process.env.AISSTREAM_API_KEY;
  if (key) startAisstream(key);
}

export function shipsLayer() {
  const items: ShipRow[] = [];
  for (const s of ships.values())
    items.push([s.mmsi, r3(s.lat), r3(s.lon), s.cog == null ? null : Math.round(s.cog), s.sog == null ? null : Math.round(s.sog * 10) / 10, s.name, s.kind, s.dest]);
  return {
    items,
    updatedAt: Math.max(digitrafficAt ?? 0, aisstreamAt ?? 0) || null,
    sources: { digitraffic: digitrafficAt, aisstream: process.env.AISSTREAM_API_KEY ? aisstreamState : 'off' },
    global: aisstreamState === 'live',
  };
}

/** Ships within ~radiusKm of a point (for chokepoint traffic counts). */
export function shipsNear(lat: number, lon: number, radiusDeg = 2.5): number {
  let n = 0;
  for (const s of ships.values()) if (Math.abs(s.lat - lat) < radiusDeg && Math.abs(s.lon - lon) < radiusDeg * 1.4) n++;
  return n;
}
