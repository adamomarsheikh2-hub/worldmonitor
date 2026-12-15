import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { feature } from 'topojson-client';

// Is a position on land? Natural Earth 1:10m land (public domain, via
// world-atlas 2.0.2). Harbour basins, docks and most rivers are too small for
// that map, so ships berthed in them count as "on land": that is the point,
// the ships layer uses it to tell vessels in port from vessels at sea.
//
// Every coastline edge is listed under the 0.1° latitude bands it crosses, so
// a lookup only tests the edges level with the point (even-odd rule).

const BANDS = 1800;
const bandOf = (lat: number) => Math.max(0, Math.min(BANDS - 1, Math.floor((lat + 90) * 10)));

/** Per band: x1, y1, x2, y2 of each edge, flat. */
let bands: Float32Array[] | null = null;
let failed = false;

function load(): Float32Array[] | null {
  if (bands || failed) return bands;
  try {
    const raw = gunzipSync(readFileSync(new URL('../data/land-10m.json.gz', import.meta.url)));
    const topo = JSON.parse(raw.toString('utf8'));
    const fc = feature(topo, topo.objects.land) as unknown as {
      features: { geometry: { type: string; coordinates: number[][][] | number[][][][] } }[];
    };
    const out: number[][] = Array.from({ length: BANDS }, () => []);
    for (const f of fc.features) {
      const polys = (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates) as number[][][][];
      for (const rings of polys)
        for (const ring of rings)
          for (let i = 1; i < ring.length; i++) {
            const [x1, y1] = ring[i - 1];
            const [x2, y2] = ring[i];
            if (y1 === y2) continue;
            for (let b = bandOf(Math.min(y1, y2)); b <= bandOf(Math.max(y1, y2)); b++) out[b].push(x1, y1, x2, y2);
          }
    }
    bands = out.map((b) => Float32Array.from(b));
  } catch (err) {
    // Without the mask every ship simply stays visible.
    failed = true;
    console.warn('[layers] land mask unavailable', (err as Error).message);
  }
  return bands;
}

export function onLand(lat: number, lon: number): boolean {
  const b = load()?.[bandOf(lat)];
  if (!b) return false;
  let inside = false;
  for (let i = 0; i < b.length; i += 4) {
    const y1 = b[i + 1];
    const y2 = b[i + 3];
    if (y1 > lat !== y2 > lat && lon < ((b[i + 2] - b[i]) * (lat - y1)) / (y2 - y1) + b[i]) inside = !inside;
  }
  return inside;
}

/** On land with no sea within about `km` in any of eight directions. */
export function farInland(lat: number, lon: number, km: number): boolean {
  if (!onLand(lat, lon)) return false;
  const dLat = km / 111.2;
  const dLon = dLat / Math.max(0.05, Math.cos((lat * Math.PI) / 180));
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    if (!onLand(lat + dLat * Math.sin(a), lon + dLon * Math.cos(a))) return false;
  }
  return true;
}
