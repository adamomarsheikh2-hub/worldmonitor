// Open Waters AIS (https://openwaters.io/ais/) — replacement for aisstream.io,
// which shuts down on 2026-12-31. See docs/providers/ais.md for terms and limits.
//
// Polls the keyless REST endpoint GET /v1/vessels once per chokepoint box. Open
// Waters relays Norway (Kystverket/BarentsWatch), Finland (Digitraffic),
// volunteer receivers and worldwide terrestrial AIS via AISHub (~1–5 min behind).
// Anonymous limits: 100 sq° per query, 20 area queries/min, 120 HTTP req/min per
// address. An optional personal token (OPENWATERS_AIS_TOKEN) raises them to
// 400 sq° and 60 queries/min. Commercial use needs a paid plan or contributor
// status — see the doc.
import { CHOKEPOINTS } from './chokepoints';

export interface OwShip {
  mmsi: number;
  lat: number;
  lon: number;
  cog: number | null;
  sog: number | null;
  name: string;
  type: number | undefined;
  dest: string;
  seen: number;
  source: string; // upstream: aishub, barentswatch, digitraffic, udp, station, aisstream …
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

export function owBoxes(): { id: string; bbox: [number, number, number, number] }[] {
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

/** One box. Throws on network/HTTP errors (RateLimited for 429). */
export async function fetchOwBox(bbox: [number, number, number, number], timeoutMs = 30000): Promise<OwShip[]> {
  const url = `${BASE}?bbox=${bbox.map((n) => n.toFixed(2)).join(',')}&max_age=30m`;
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
    const j = (await res.json()) as { features?: OwFeature[] };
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
        cog: typeof p.cog === 'number' ? p.cog : null,
        sog: typeof p.sog === 'number' ? p.sog : null,
        name: (p.name ?? '').trim(),
        type: p.type,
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
 * Polls every chokepoint box once, spaced GAP_MS apart. Calls onShips per box.
 * Returns how many boxes answered. Stops early on 429 and reports the wait.
 */
export async function pollOw(
  onShips: (rows: OwShip[]) => void,
): Promise<{ ok: number; total: number; retryAfterMs: number | null; lastError: string | null }> {
  const boxes = owBoxes();
  let ok = 0;
  let lastError: string | null = null;
  for (let i = 0; i < boxes.length; i++) {
    if (i > 0) await new Promise((r) => setTimeout(r, GAP_MS));
    try {
      onShips(await fetchOwBox(boxes[i].bbox));
      ok++;
    } catch (err) {
      if (err instanceof RateLimited) return { ok, total: boxes.length, retryAfterMs: err.retryAfterMs, lastError: err.message };
      lastError = `${boxes[i].id}: ${(err as Error).message}`;
    }
  }
  return { ok, total: boxes.length, retryAfterMs: null, lastError };
}
