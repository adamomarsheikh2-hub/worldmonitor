import { onWake, whileActive } from '../activity';
// All tracked flights worldwide from the OpenSky Network.
// OpenSky refuses anonymous requests from cloud hosts (e.g. Railway), so on a
// server set OPENSKY_CLIENT_ID / OPENSKY_CLIENT_SECRET (free account → API
// client). Anonymous: ~400 credits/day → every 15 min. With an account:
// 4,000/day → every 5 min. A global snapshot costs 4 credits.
export type FlightRow = [lat: number, lon: number, track: number | null, altM: number | null, callsign: string, origin: string];

let rows: FlightRow[] = [];
let updatedAt: number | null = null;
let ok = false;
let error: string | null = null;

const authed = () => !!(process.env.OPENSKY_CLIENT_ID && process.env.OPENSKY_CLIENT_SECRET);
let token: { value: string; exp: number } | null = null;

async function bearer(): Promise<string | null> {
  if (!authed()) return null;
  if (token && Date.now() < token.exp) return token.value;
  const res = await fetch('https://auth.opensky-network.org/auth/realms/opensky-network/protocol/openid-connect/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: process.env.OPENSKY_CLIENT_ID!,
      client_secret: process.env.OPENSKY_CLIENT_SECRET!,
    }),
  });
  if (!res.ok) throw new Error(`OpenSky login failed (http ${res.status})`);
  const j = (await res.json()) as { access_token: string; expires_in: number };
  token = { value: j.access_token, exp: Date.now() + (j.expires_in - 60) * 1000 };
  return token.value;
}

const r1 = (n: number) => Math.round(n * 10) / 10;

async function refresh(): Promise<void> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45000);
  try {
    const headers: Record<string, string> = { 'User-Agent': 'worldmonitor/1.0 (open-source dashboard)' };
    const b = await bearer();
    if (b) headers.Authorization = `Bearer ${b}`;
    const res = await fetch('https://opensky-network.org/api/states/all', {
      signal: controller.signal,
      headers,
    });
    if (!res.ok) throw new Error(`http ${res.status}`);
    const j = (await res.json()) as { states?: unknown[][] };
    const next: FlightRow[] = [];
    for (const s of j.states ?? []) {
      const lon = s[5];
      const lat = s[6];
      if (typeof lat !== 'number' || typeof lon !== 'number' || s[8] === true) continue; // skip aircraft on the ground
      const alt = typeof s[7] === 'number' ? Math.round(s[7] as number) : null;
      next.push([r1(lat), r1(lon), typeof s[10] === 'number' ? Math.round(s[10] as number) : null, alt, String(s[1] ?? '').trim(), String(s[2] ?? '')]);
    }
    rows = next;
    updatedAt = Date.now();
    ok = true;
    error = null;
  } catch (err) {
    ok = false;
    error = authed() ? (err as Error).message : 'blocked';
    console.warn('[layers] flights refresh failed', (err as Error).message);
  } finally {
    clearTimeout(timer);
  }
}

export function startFlights(): void {
  setTimeout(refresh, 20 * 1000);
  whileActive(refresh, (authed() ? 5 : 15) * 60 * 1000);
  onWake(refresh);
}

export const flights = () => ({ items: rows, updatedAt, ok, error });
