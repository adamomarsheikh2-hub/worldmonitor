import { onWake, whileActive } from '../activity';
// Military aircraft broadcasting ADS-B, from adsb.lol's public /v2/mil feed
// (community-run, no key). Only aircraft that choose to transmit show up.
// track: null when the feed has no track/heading. altFt: 0 = on the ground
// ("ground" in the feed), null = altitude not reported.
export type AircraftRow = [hex: string, lat: number, lon: number, track: number | null, altFt: number | null, speedKt: number | null, callsign: string, type: string, reg: string];

let rows: AircraftRow[] = [];
let updatedAt: number | null = null;
let ok = false;

const r2 = (n: number) => Math.round(n * 100) / 100;

// adsb.lol's keyless limit is ~500 requests/day per IP. Poll every 4 minutes
// (360/day) and back off exponentially on 429, honouring Retry-After.
const POLL_MS = 4 * 60 * 1000;
const MAX_BACKOFF_MS = 6 * 3600 * 1000;
let backoffMs = 0;
let backoffUntil = 0;

function retryAfterMs(h: string | null): number {
  if (!h) return 0;
  const s = Number(h);
  if (Number.isFinite(s)) return Math.max(0, s * 1000);
  const t = Date.parse(h);
  return Number.isFinite(t) ? Math.max(0, t - Date.now()) : 0;
}

async function refresh(): Promise<void> {
  if (Date.now() < backoffUntil) return;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const res = await fetch('https://api.adsb.lol/v2/mil', {
      signal: controller.signal,
      headers: { 'User-Agent': 'worldmonitor/1.0 (open-source dashboard)' },
    });
    if (res.status === 429) {
      await res.body?.cancel().catch(() => {});
      backoffMs = Math.min(MAX_BACKOFF_MS, backoffMs ? backoffMs * 2 : POLL_MS * 2);
      const wait = Math.min(MAX_BACKOFF_MS, Math.max(backoffMs, retryAfterMs(res.headers.get('retry-after'))));
      backoffUntil = Date.now() + wait;
      throw new Error(`http 429 — backing off ${Math.round(wait / 60000)} min`);
    }
    if (!res.ok) throw new Error(`http ${res.status}`);
    backoffMs = 0;
    const j = (await res.json()) as { ac?: Record<string, unknown>[] };
    const next: AircraftRow[] = [];
    for (const a of j.ac ?? []) {
      const lat = a.lat as number | undefined;
      const lon = a.lon as number | undefined;
      if (typeof lat !== 'number' || typeof lon !== 'number') continue;
      if (typeof a.seen_pos === 'number' && a.seen_pos > 120) continue; // stale position
      // "ground" → 0; no barometric altitude → geometric altitude, else unknown (null).
      const alt = typeof a.alt_baro === 'number' ? a.alt_baro : a.alt_baro === 'ground' ? 0 : typeof a.alt_geom === 'number' ? a.alt_geom : null;
      const hdg = [a.track, a.true_heading, a.mag_heading].find((v): v is number => typeof v === 'number' && Number.isFinite(v));
      next.push([
        String(a.hex ?? ''),
        r2(lat),
        r2(lon),
        hdg == null ? null : Math.round(hdg),
        alt,
        typeof a.gs === 'number' ? Math.round(a.gs) : null,
        String(a.flight ?? '').trim(),
        String(a.t ?? ''),
        String(a.r ?? ''),
      ]);
    }
    rows = next;
    updatedAt = Date.now();
    ok = true;
  } catch (err) {
    ok = false;
    console.warn('[layers] aircraft refresh failed', (err as Error).message);
  } finally {
    clearTimeout(timer);
  }
}

export function startAircraft(): void {
  refresh();
  whileActive(refresh, POLL_MS);
  onWake(refresh);
}

export const aircraft = () => ({ items: rows, updatedAt, ok });
