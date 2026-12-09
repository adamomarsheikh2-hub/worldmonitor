// All tracked flights worldwide from the OpenSky Network's anonymous API.
// Anonymous use is limited to ~400 credits/day and a global snapshot costs 4,
// so this refreshes every 15 minutes (~96 calls/day).
export type FlightRow = [lat: number, lon: number, track: number, altM: number | null, callsign: string, origin: string];

let rows: FlightRow[] = [];
let updatedAt: number | null = null;
let ok = false;

const r1 = (n: number) => Math.round(n * 10) / 10;

async function refresh(): Promise<void> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45000);
  try {
    const res = await fetch('https://opensky-network.org/api/states/all', {
      signal: controller.signal,
      headers: { 'User-Agent': 'worldmonitor/1.0 (open-source dashboard)' },
    });
    if (!res.ok) throw new Error(`http ${res.status}`);
    const j = (await res.json()) as { states?: unknown[][] };
    const next: FlightRow[] = [];
    for (const s of j.states ?? []) {
      const lon = s[5];
      const lat = s[6];
      if (typeof lat !== 'number' || typeof lon !== 'number' || s[8] === true) continue; // skip aircraft on the ground
      const alt = typeof s[7] === 'number' ? Math.round(s[7] as number) : null;
      next.push([r1(lat), r1(lon), Math.round(Number(s[10] ?? 0)), alt, String(s[1] ?? '').trim(), String(s[2] ?? '')]);
    }
    rows = next;
    updatedAt = Date.now();
    ok = true;
  } catch (err) {
    ok = false;
    console.warn('[layers] flights refresh failed', (err as Error).message);
  } finally {
    clearTimeout(timer);
  }
}

export function startFlights(): void {
  setTimeout(refresh, 20 * 1000);
  setInterval(refresh, 15 * 60 * 1000);
}

export const flights = () => ({ items: rows, updatedAt, ok });
