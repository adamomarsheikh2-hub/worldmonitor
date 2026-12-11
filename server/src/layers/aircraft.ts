import { onWake, whileActive } from '../activity';
// Military aircraft broadcasting ADS-B, from adsb.lol's public /v2/mil feed
// (community-run, no key). Only aircraft that choose to transmit show up.
export type AircraftRow = [hex: string, lat: number, lon: number, track: number, altFt: number | null, speedKt: number | null, callsign: string, type: string, reg: string];

let rows: AircraftRow[] = [];
let updatedAt: number | null = null;
let ok = false;

const r2 = (n: number) => Math.round(n * 100) / 100;

async function refresh(): Promise<void> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const res = await fetch('https://api.adsb.lol/v2/mil', {
      signal: controller.signal,
      headers: { 'User-Agent': 'worldmonitor/1.0 (open-source dashboard)' },
    });
    if (!res.ok) throw new Error(`http ${res.status}`);
    const j = (await res.json()) as { ac?: Record<string, unknown>[] };
    const next: AircraftRow[] = [];
    for (const a of j.ac ?? []) {
      const lat = a.lat as number | undefined;
      const lon = a.lon as number | undefined;
      if (typeof lat !== 'number' || typeof lon !== 'number') continue;
      if (typeof a.seen_pos === 'number' && a.seen_pos > 120) continue; // stale position
      const alt = typeof a.alt_baro === 'number' ? a.alt_baro : null; // "ground" → null
      next.push([
        String(a.hex ?? ''),
        r2(lat),
        r2(lon),
        Math.round(Number(a.track ?? a.true_heading ?? 0)),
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
  whileActive(refresh, 90 * 1000);
  onWake(refresh);
}

export const aircraft = () => ({ items: rows, updatedAt, ok });
