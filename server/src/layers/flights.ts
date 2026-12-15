import { onWake, whileActive } from '../activity';
import { ADSBFI_URL, adsbAltFt, adsbHeading, adsbfiGet, adsbfiPausedFor } from './adsbfi';
// NOT STARTED since 2026-12-15: the user dropped the commercial "All flights"
// layer (routes.ts no longer calls startFlights() or serves /api/layers/flights).
// Kept, unused, so the adsb.fi circle tiling can be brought back without
// rewriting it. Nothing imports this file.
//
// All tracked flights worldwide, merged from two sources and deduped by ICAO
// hex (terms and limits: docs/providers/adsb.md):
//  - adsb.fi open data (keyless, works from cloud hosts): 250 nm circles over a
//    grid of ~850 points, one request every ~1.1 s (their limit is 1/s per IP).
//    Circles that came back empty are rechecked only every QUIET_EVERY passes,
//    so a pass over the busy ones takes a few minutes.
//  - OpenSky Network: one global snapshot. Refuses anonymous requests from cloud
//    hosts (e.g. Railway), so it is used there only when OPENSKY_CLIENT_ID /
//    OPENSKY_CLIENT_SECRET are set (free account → API client). Budget: a global
//    call costs 4 credits; free accounts get 4,000/day, so every 2 min with an
//    account (720 calls = 2,880 credits/day) and every 15 min anonymously
//    (96 calls = 384 of the ~400 anonymous credits).
// Positions are only ever what a source reported; nothing is extrapolated.
// Aircraft on the ground are left out.
export type FlightRow = [
  lat: number,
  lon: number,
  track: number | null,
  altM: number | null,
  callsign: string,
  origin: string,
  hex: string,
  type: string,
  reg: string,
];

interface Flight {
  hex: string;
  lat: number;
  lon: number;
  track: number | null;
  altM: number | null;
  callsign: string;
  origin: string;
  type: string;
  reg: string;
  seen: number; // ms epoch of the position
  src: 'adsbfi' | 'opensky';
}

const byHex = new Map<string, Flight>();
let updatedAt: number | null = null;

const r2 = (n: number) => Math.round(n * 100) / 100;
const FT_TO_M = 0.3048;
// Anything not refreshed for this long is dropped (landed, out of coverage).
const MAX_AGE_MS = 20 * 60 * 1000;

function upsert(f: Flight): void {
  const cur = byHex.get(f.hex);
  if (cur && cur.seen > f.seen) {
    // Keep the fresher position; fill in fields the other source lacks.
    if (!cur.origin) cur.origin = f.origin;
    if (!cur.type) cur.type = f.type;
    if (!cur.reg) cur.reg = f.reg;
    if (!cur.callsign) cur.callsign = f.callsign;
    return;
  }
  if (cur) {
    f.origin ||= cur.origin;
    f.type ||= cur.type;
    f.reg ||= cur.reg;
    f.callsign ||= cur.callsign;
  }
  byHex.set(f.hex, f);
}

// ---- adsb.fi tiles -----------------------------------------------------------
const RADIUS_NM = 250;
const R_KM = RADIUS_NM * 1.852;
const KM_PER_DEG = 111.2;
const QUIET_EVERY = 6;
// While nobody has asked for the flights layer for DEMAND_MS, scan slowly
// (one circle every IDLE_GAP_MS) to keep load on the volunteer service low.
const DEMAND_MS = 15 * 60 * 1000;
const IDLE_GAP_MS = 10 * 1000;

interface Tile {
  lat: number;
  lon: number;
  count: number; // aircraft in the last answer; -1 = never asked
  pri: number; // 0 = likely busy, scanned first on the first pass
}

/** Hexagonal grid of 250 nm circles that covers 56° S – 76° N without gaps. */
function buildTiles(): Tile[] {
  const out: Tile[] = [];
  const dLat = (1.5 * R_KM) / KM_PER_DEG;
  let row = 0;
  for (let lat = -56; lat <= 76; lat += dLat, row++) {
    const dLon = (Math.sqrt(3) * R_KM) / (KM_PER_DEG * Math.cos((lat * Math.PI) / 180));
    const n = Math.ceil(360 / dLon);
    const step = 360 / n;
    const off = (row % 2) * (step / 2);
    for (let i = 0; i < n; i++) {
      const lon = ((((-180 + off + i * step + 180) % 360) + 360) % 360) - 180;
      const la = r2(lat);
      const lo = r2(lon);
      // Dense ADS-B coverage: North America, Europe / Middle East, East Asia.
      const busy = la > 20 && la < 62 && ((lo > -130 && lo < -60) || (lo > -15 && lo < 60) || (lo > 100 && lo < 145));
      out.push({ lat: la, lon: lo, count: -1, pri: busy ? 0 : 1 });
    }
  }
  return out;
}

const tiles = buildTiles();
let lastDemand = 0;
let pass = 0;
let passAt: number | null = null; // end of the last full pass
let passMs: number | null = null;
let tilesAsked = 0;
let adsbfiAt: number | null = null;
let adsbfiError: string | null = null;

/** The flights route calls this so the scan speeds up while someone is watching. */
export function flightsDemand(): void {
  lastDemand = Date.now();
}

/** Great-circle distance in km (for dropping aircraft that left a circle). */
function km(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = Math.PI / 180;
  const a =
    Math.sin(((lat2 - lat1) * R) / 2) ** 2 + Math.cos(lat1 * R) * Math.cos(lat2 * R) * Math.sin(((lon2 - lon1) * R) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(a)));
}

async function scanTile(t: Tile): Promise<void> {
  const askedAt = Date.now();
  const { ac, now } = await adsbfiGet(`/v3/lat/${t.lat}/lon/${t.lon}/dist/${RADIUS_NM}`);
  const here = new Set<string>();
  let n = 0;
  for (const a of ac) {
    if (typeof a.lat !== 'number' || typeof a.lon !== 'number' || !a.hex) continue;
    n++;
    if (typeof a.seen_pos === 'number' && a.seen_pos > 120) continue; // stale position
    const ft = adsbAltFt(a);
    if (ft === 0) continue; // on the ground
    const hex = a.hex.toLowerCase();
    here.add(hex);
    upsert({
      hex,
      lat: r2(a.lat),
      lon: r2(a.lon),
      track: adsbHeading(a),
      altM: ft == null ? null : Math.round(ft * FT_TO_M),
      callsign: (a.flight ?? '').trim(),
      origin: '',
      type: a.t ?? '',
      reg: a.r ?? '',
      seen: now - (a.seen_pos ?? 0) * 1000,
      src: 'adsbfi',
    });
  }
  // Aircraft this circle used to show but no longer reports have landed or left
  // coverage: drop them now (unless another source has a newer fix).
  const inner = R_KM - 5;
  for (const [hex, f] of byHex)
    if (f.src === 'adsbfi' && f.seen < askedAt - 60_000 && !here.has(hex) && km(t.lat, t.lon, f.lat, f.lon) < inner) byHex.delete(hex);
  t.count = n;
  tilesAsked++;
  adsbfiAt = Date.now();
  updatedAt = adsbfiAt;
  adsbfiError = null;
}

async function scanLoop(): Promise<void> {
  for (;;) {
    const quietTurn = pass % QUIET_EVERY === 0;
    const queue = tiles
      .filter((t) => quietTurn || t.count !== 0)
      .sort((a, b) => (pass === 0 ? a.pri - b.pri : 0));
    const start = Date.now();
    for (const t of queue) {
      try {
        await scanTile(t);
      } catch (err) {
        adsbfiError = (err as Error).message;
        // Paused after an error: wait it out rather than spin through the queue.
        const wait = adsbfiPausedFor();
        if (wait > 0) {
          console.warn('[layers] adsb.fi', adsbfiError);
          await new Promise((r) => setTimeout(r, wait));
        }
      }
      if (Date.now() - lastDemand > DEMAND_MS) await new Promise((r) => setTimeout(r, IDLE_GAP_MS));
    }
    pass++;
    passAt = Date.now();
    passMs = passAt - start;
    prune();
    updatedAt = Date.now();
    // Tiny pause between passes so a pass with nothing to ask can't spin.
    await new Promise((r) => setTimeout(r, 5000));
  }
}

// ---- OpenSky (optional) -------------------------------------------------------
const authed = () => !!(process.env.OPENSKY_CLIENT_ID && process.env.OPENSKY_CLIENT_SECRET);
let token: { value: string; exp: number } | null = null;
let openskyAt: number | null = null;
let openskyError: string | null = null;
let openskyFails = 0;
let openskySkipUntil = 0;

/** "auth: fetch failed (ETIMEDOUT)" — which step failed and the network cause, for the logs. */
function describe(step: string, err: unknown): string {
  const e = err as Error & { cause?: { code?: string; message?: string } };
  const cause = e.cause?.code || e.cause?.message;
  return `${step}: ${e.name === 'AbortError' ? 'timeout' : e.message}${cause ? ` (${cause})` : ''}`;
}

async function timed(url: string, init: RequestInit, ms: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function bearer(): Promise<string | null> {
  if (!authed()) return null;
  if (token && Date.now() < token.exp) return token.value;
  let res: Response;
  try {
    res = await timed(
      'https://auth.opensky-network.org/auth/realms/opensky-network/protocol/openid-connect/token',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'client_credentials',
          client_id: process.env.OPENSKY_CLIENT_ID!,
          client_secret: process.env.OPENSKY_CLIENT_SECRET!,
        }),
      },
      20000,
    );
  } catch (err) {
    throw new Error(describe('auth.opensky-network.org', err));
  }
  if (!res.ok) {
    await res.body?.cancel().catch(() => {});
    throw new Error(`auth.opensky-network.org: login failed (http ${res.status})`);
  }
  const j = (await res.json()) as { access_token: string; expires_in: number };
  token = { value: j.access_token, exp: Date.now() + (j.expires_in - 60) * 1000 };
  return token.value;
}

async function refreshOpensky(): Promise<void> {
  if (Date.now() < openskySkipUntil) return;
  try {
    const headers: Record<string, string> = { 'User-Agent': 'worldmonitor/1.0 (open-source dashboard)' };
    const b = await bearer();
    if (b) headers.Authorization = `Bearer ${b}`;
    let res: Response;
    try {
      res = await timed('https://opensky-network.org/api/states/all', { headers }, 45000);
    } catch (err) {
      throw new Error(describe('opensky-network.org/api/states/all', err));
    }
    if (res.status === 429) {
      // Daily credits used up: OpenSky says when they come back.
      const s = Number(res.headers.get('x-rate-limit-retry-after-seconds'));
      openskySkipUntil = Date.now() + (Number.isFinite(s) && s > 0 ? s * 1000 : 3_600_000);
    }
    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      throw new Error(`opensky-network.org/api/states/all: http ${res.status}`);
    }
    const j = (await res.json()) as { time?: number; states?: unknown[][] };
    const snapshot = typeof j.time === 'number' ? j.time * 1000 : Date.now();
    for (const s of j.states ?? []) {
      const lon = s[5];
      const lat = s[6];
      if (typeof lat !== 'number' || typeof lon !== 'number' || s[8] === true || typeof s[0] !== 'string') continue;
      const t = typeof s[3] === 'number' ? (s[3] as number) * 1000 : snapshot; // time_position
      if (snapshot - t > 120_000) continue; // stale position
      const altM = typeof s[13] === 'number' ? s[13] : s[7]; // geometric, else barometric
      upsert({
        hex: s[0].toLowerCase(),
        lat: r2(lat),
        lon: r2(lon),
        track: typeof s[10] === 'number' ? Math.round(s[10] as number) : null,
        altM: typeof altM === 'number' ? Math.round(altM) : null,
        callsign: String(s[1] ?? '').trim(),
        origin: String(s[2] ?? ''),
        type: '',
        reg: '',
        seen: t,
        src: 'opensky',
      });
    }
    openskyAt = Date.now();
    openskyError = null;
    openskyFails = 0;
    updatedAt = Date.now();
  } catch (err) {
    // OpenSky is optional: a failure never touches the adsb.fi aircraft already
    // in the map. Back off instead of retrying every cycle: with an account
    // 4, 8, 16 … up to 60 min; anonymous (refused from cloud hosts) 6 h after
    // 3 failures in a row.
    openskyFails++;
    openskyError = (err as Error).message;
    const backoff = authed()
      ? Math.min(3_600_000, 2 * 60_000 * 2 ** openskyFails)
      : openskyFails >= 3
        ? 6 * 3_600_000
        : 0;
    openskySkipUntil = Math.max(openskySkipUntil, Date.now() + backoff);
    if (openskyFails <= 3 || openskyFails % 10 === 0 || authed())
      console.warn(`[layers] opensky failed (${openskyFails} in a row, next try in ${Math.round(backoff / 60000)} min): ${openskyError}`);
  }
}

function prune(): void {
  const cut = Date.now() - MAX_AGE_MS;
  for (const [k, f] of byHex) if (f.seen < cut) byHex.delete(k);
}

export function startFlights(): void {
  scanLoop().catch((err) => console.warn('[layers] adsb.fi scan stopped', (err as Error).message));
  setTimeout(refreshOpensky, 20 * 1000);
  whileActive(refreshOpensky, (authed() ? 2 : 15) * 60 * 1000);
  setInterval(prune, 60 * 1000);
  onWake(refreshOpensky);
}

export const FLIGHTS_ATTRIBUTION = { adsbfi: ADSBFI_URL, opensky: 'https://opensky-network.org' };

export function flights() {
  const items: FlightRow[] = [];
  const bySrc = { adsbfi: 0, opensky: 0 };
  for (const f of byHex.values()) {
    items.push([f.lat, f.lon, f.track, f.altM, f.callsign, f.origin, f.hex, f.type, f.reg]);
    bySrc[f.src]++;
  }
  const ok = items.length > 0;
  return {
    items,
    updatedAt,
    ok,
    // 'blocked' only when nothing at all is available (adsb.fi down and OpenSky refused).
    error: ok ? null : (adsbfiError ?? openskyError ?? null),
    sources: {
      adsbfi: {
        n: bySrc.adsbfi, // aircraft whose newest fix came from this source
        at: adsbfiAt,
        error: adsbfiError,
        pass,
        passMs,
        passAt,
        tilesAsked,
        busyTiles: tiles.filter((t) => t.count > 0).length,
        tiles: tiles.length,
        fast: Date.now() - lastDemand <= DEMAND_MS,
      },
      opensky: { n: bySrc.opensky, at: openskyAt, error: openskyError, authed: authed() },
    },
  };
}
