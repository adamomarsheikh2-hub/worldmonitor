import { onWake, whileActive } from '../activity';
import { adsbAltFt, adsbHeading, adsbfiGet, type AdsbAc } from './adsbfi';
// Military aircraft broadcasting ADS-B, merged by ICAO hex from two keyless
// community feeds: adsb.lol /v2/mil and adsb.fi /v2/mil (docs/providers/adsb.md).
// Each network has receivers the other lacks. Only aircraft that choose to
// transmit show up.
// track: null when the feed has no track/heading. altFt: 0 = on the ground
// ("ground" in the feed), null = altitude not reported.
export type AircraftRow = [hex: string, lat: number, lon: number, track: number | null, altFt: number | null, speedKt: number | null, callsign: string, type: string, reg: string];

let updatedAt: number | null = null;
let ok = false;

const r2 = (n: number) => Math.round(n * 100) / 100;

// Latest list from each feed; the layer is their union, fresher fix wins.
type Fix = { row: AircraftRow; seen: number };
let fromLol = new Map<string, Fix>();
let fromFi = new Map<string, Fix>();
let lolAt = 0;
let fiAt = 0;

function parse(list: AdsbAc[], now: number): Map<string, Fix> {
  const out = new Map<string, Fix>();
  for (const a of list) {
    if (typeof a.lat !== 'number' || typeof a.lon !== 'number' || !a.hex) continue;
    if (typeof a.seen_pos === 'number' && a.seen_pos > 120) continue; // stale position
    const hex = a.hex.toLowerCase();
    out.set(hex, {
      row: [
        hex,
        r2(a.lat),
        r2(a.lon),
        adsbHeading(a),
        adsbAltFt(a),
        typeof a.gs === 'number' ? Math.round(a.gs) : null,
        String(a.flight ?? '').trim(),
        String(a.t ?? ''),
        String(a.r ?? ''),
      ],
      seen: now - (a.seen_pos ?? 0) * 1000,
    });
  }
  return out;
}

function merged(): AircraftRow[] {
  // A feed that has not answered for 15 min no longer counts.
  const cut = Date.now() - 15 * 60 * 1000;
  const all = new Map<string, Fix>();
  for (const [src, at] of [
    [fromLol, lolAt],
    [fromFi, fiAt],
  ] as const) {
    if (at < cut) continue;
    for (const [hex, f] of src) {
      const cur = all.get(hex);
      if (!cur || f.seen > cur.seen) all.set(hex, f);
    }
  }
  return [...all.values()].map((f) => f.row);
}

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
    const j = (await res.json()) as { ac?: AdsbAc[]; now?: number };
    fromLol = parse(j.ac ?? [], typeof j.now === 'number' ? j.now : Date.now());
    lolAt = Date.now();
    updatedAt = Date.now();
    ok = true;
  } catch (err) {
    ok = fiAt > Date.now() - 15 * 60 * 1000;
    console.warn('[layers] aircraft (adsb.lol) refresh failed', (err as Error).message);
  } finally {
    clearTimeout(timer);
  }
}

// adsb.fi: one request per poll through the shared 1 req/s queue (adsbfi.ts).
const FI_POLL_MS = 2 * 60 * 1000;
async function refreshFi(): Promise<void> {
  try {
    const { ac, now } = await adsbfiGet('/v2/mil');
    fromFi = parse(ac, now);
    fiAt = Date.now();
    updatedAt = Date.now();
    ok = true;
  } catch (err) {
    console.warn('[layers] aircraft (adsb.fi) refresh failed', (err as Error).message);
  }
}

export function startAircraft(): void {
  refresh();
  refreshFi();
  whileActive(refresh, POLL_MS);
  whileActive(refreshFi, FI_POLL_MS);
  onWake(refresh);
}

export const aircraft = () => ({
  items: merged(),
  updatedAt,
  ok,
  sources: { adsblol: { at: lolAt || null, n: fromLol.size }, adsbfi: { at: fiAt || null, n: fromFi.size } },
});
