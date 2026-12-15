// adsb.fi open data (https://github.com/adsbfi/opendata): keyless ADS-B from a
// community receiver network. Terms and limits: docs/providers/adsb.md.
//  - Public endpoints: 1 request per second per IP. Every request to adsb.fi in
//    this process goes through get(), which keeps them at least MIN_GAP_MS apart.
//  - Errors (400/401/403/404/429) count toward a temporary IP ban, so on any of
//    them the queue stops for a while instead of retrying.
//  - Personal, non-commercial use only; credit adsb.fi with a link (the Layers
//    panel shows it).

const BASE = 'https://opendata.adsb.fi/api';
const MIN_GAP_MS = 1100; // a little over the 1 req/s limit
const UA = 'worldmonitor/1.0 (open-source dashboard)';

export const ADSBFI_URL = 'https://adsb.fi';

let chain: Promise<unknown> = Promise.resolve();
let lastAt = 0;
let pauseUntil = 0;
let strikes = 0;

export class AdsbfiPaused extends Error {
  constructor(public untilMs: number) {
    super(`adsb.fi paused for ${Math.round((untilMs - Date.now()) / 1000)} s`);
  }
}

export interface AdsbAc {
  hex?: string;
  flight?: string;
  r?: string;
  t?: string;
  lat?: number;
  lon?: number;
  alt_baro?: number | 'ground';
  alt_geom?: number;
  gs?: number;
  track?: number;
  true_heading?: number;
  mag_heading?: number;
  seen_pos?: number;
  seen?: number;
}

/** Feet; 0 = on the ground; null = not reported. Same rule for adsb.lol and adsb.fi. */
export const adsbAltFt = (a: AdsbAc): number | null =>
  typeof a.alt_baro === 'number' ? a.alt_baro : a.alt_baro === 'ground' ? 0 : typeof a.alt_geom === 'number' ? a.alt_geom : null;

/** Track, else true heading, else magnetic heading; null when none is sent. */
export const adsbHeading = (a: AdsbAc): number | null => {
  const h = [a.track, a.true_heading, a.mag_heading].find((v): v is number => typeof v === 'number' && Number.isFinite(v));
  return h == null ? null : Math.round(h);
};

/** Time adsb.fi is paused for after an error (0 = running). */
export const adsbfiPausedFor = () => Math.max(0, pauseUntil - Date.now());

async function once(path: string, timeoutMs: number): Promise<{ ac: AdsbAc[]; now: number }> {
  if (Date.now() < pauseUntil) throw new AdsbfiPaused(pauseUntil);
  const wait = lastAt + MIN_GAP_MS - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastAt = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${BASE}${path}`, { signal: controller.signal, headers: { 'User-Agent': UA } });
    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      // Back off hard on any error: 429 honours Retry-After (min 2 min), other
      // errors pause 1, 2, 4 … up to 60 min so a broken path can't earn an IP ban.
      strikes++;
      const ra = Number(res.headers.get('retry-after'));
      const ms =
        res.status === 429
          ? Math.max(120_000, Number.isFinite(ra) ? ra * 1000 : 0) * Math.min(8, 2 ** (strikes - 1))
          : Math.min(3_600_000, 60_000 * 2 ** (strikes - 1));
      pauseUntil = Date.now() + ms;
      throw new Error(`http ${res.status} — pausing adsb.fi ${Math.round(ms / 60000)} min`);
    }
    strikes = 0;
    const j = (await res.json()) as { ac?: AdsbAc[]; aircraft?: AdsbAc[]; now?: number };
    return { ac: j.ac ?? j.aircraft ?? [], now: typeof j.now === 'number' ? j.now : Date.now() };
  } finally {
    clearTimeout(timer);
  }
}

/** One adsb.fi request, queued behind every other one in this process. */
export function adsbfiGet(path: string, timeoutMs = 20000): Promise<{ ac: AdsbAc[]; now: number }> {
  const p = chain.then(() => once(path, timeoutMs));
  chain = p.catch(() => {});
  return p;
}
