// Shared world-atlas loader. Parsed features are cached in a module variable
// so the dashboard globe can build synchronously once the intro has loaded it
// (no second fetch, no async gap → no flash on the intro→monitor handoff).
import { feature } from 'topojson-client';
import { geoCentroid, geoDistance } from 'd3';
import { MICROSTATES } from '../data/microstates';

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface CountryFeature {
  type: 'Feature';
  id?: string;
  properties: { name: string; micro?: boolean };
  geometry: unknown;
}

let cache: CountryFeature[] | null = null;
let inflight: Promise<CountryFeature[]> | null = null;

/** Synchronous access — non-null once loaded. */
export function worldFeatures(): CountryFeature[] | null {
  return cache;
}

/** Fetch, retrying with backoff (a deploy or a flaky link can fail one request). */
async function fetchAtlas(url: string): Promise<any> {
  const waits = [1000, 3000, 8000];
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url);
      // A 502 page during a deploy is HTML: don't try to parse it as the atlas.
      if (!r.ok) throw new Error(`atlas ${r.status}`);
      return await r.json();
    } catch (e) {
      if (i >= waits.length) throw e;
      await new Promise((res) => setTimeout(res, waits[i]));
    }
  }
}

/** Fetch + parse once; subsequent calls resolve from cache. */
export function loadWorldFeatures(): Promise<CountryFeature[]> {
  if (cache) return Promise.resolve(cache);
  if (inflight) return inflight;
  inflight = fetchAtlas('/countries-110m.json')
    .then((w: any) => {
      const shapes = (feature(w, w.objects.countries) as any).features as CountryFeature[];
      // Microstates the atlas has no shape for are points, drawn as a small dot
      // of constant size until their real shape is big enough to see.
      const have = new Set(shapes.map((f) => String(f.id)));
      const dots: CountryFeature[] = MICROSTATES.filter(([id]) => !have.has(id)).map(([id, name, lon, lat]) => ({
        type: 'Feature',
        id,
        properties: { name, micro: true },
        geometry: { type: 'Point', coordinates: [lon, lat] },
      }));
      cache = [...shapes, ...dots];
      return cache;
    })
    .catch((e) => {
      // Forget the failed attempt, or every later call would get the same
      // rejected promise and the globe could never recover without a reload.
      inflight = null;
      throw e;
    });
  return inflight;
}

/** A finer (1:50m) shape for a country, with a circle around it for culling. */
export interface DetailShape {
  feature: CountryFeature;
  center: [number, number];
  /** Angular radius in radians that holds the whole shape. */
  radius: number;
  /** Microstates only: angular radius of the largest island or part, and the shape with the dot added. */
  main?: number;
  dotted?: CountryFeature;
}

// Areas the 1:110m atlas draws as part of a country but 1:50m keeps apart;
// merged back the same way so they don't turn into sea: Hong Kong, Macau,
// Åland, and the Siachen Glacier (by name: it has no id), which the 1:110m
// atlas puts in Pakistan. Both maps must show the same borders.
const PART_OF: Record<string, string> = { '344': '156', '446': '156', '248': '246', 'Siachen Glacier': '586' };

let detail: Map<CountryFeature, DetailShape> | null = null;
let detailInflight = false;
let detailRetryAt = 0;

const polygonsOf = (f: any): any[] => (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates);

/** The finer shapes by base feature, or null until loaded. */
export const detailShapes = () => detail;

/**
 * Load the finer coastline (~230 KB gzipped) the first time the globe is zoomed
 * in. `onReady` runs once when it arrives; on failure the coarse map stays and
 * a later zoom tries again.
 */
export function loadDetailShapes(onReady: () => void): void {
  if (detail || detailInflight || !cache || Date.now() < detailRetryAt) return;
  detailInflight = true;
  const base = cache;
  fetchAtlas('/countries-50m.json')
    .then((w: any) => {
      const fine = (feature(w, w.objects.countries) as any).features as any[];
      const byId = new Map<string, any>();
      const byName = new Map<string, any>();
      for (const f of fine) {
        byName.set(f.properties.name, f);
        if (f.id != null && (!byId.has(String(f.id)) || polygonsOf(f).length > polygonsOf(byId.get(String(f.id))).length)) byId.set(String(f.id), f);
      }
      const extra = new Map<string, any[]>();
      for (const [part, whole] of Object.entries(PART_OF)) {
        const p = byId.get(part) ?? byName.get(part);
        if (p) extra.set(whole, [...(extra.get(whole) ?? []), ...polygonsOf(p)]);
      }
      const out = new Map<CountryFeature, DetailShape>();
      for (const b of base) {
        const f = byName.get(b.properties.name) ?? (b.id != null ? byId.get(String(b.id)) : undefined);
        if (!f) continue;
        const add = extra.get(String(b.id));
        const shape = add ? { ...f, geometry: { type: 'MultiPolygon', coordinates: [...polygonsOf(f), ...add] } } : f;
        const center = geoCentroid(shape) as [number, number];
        let radius = 0;
        for (const poly of polygonsOf(shape)) for (const pt of poly[0]) radius = Math.max(radius, geoDistance(center, pt));
        if (!b.properties.micro) {
          out.set(b, { feature: shape, center, radius });
          continue;
        }
        let main = 0;
        for (const poly of polygonsOf(shape)) {
          const c = geoCentroid({ type: 'Polygon', coordinates: poly });
          main = Math.max(main, ...poly[0].map((pt: [number, number]) => geoDistance(c, pt)));
        }
        const dotted = { ...b, geometry: { type: 'GeometryCollection', geometries: [b.geometry, shape.geometry] } };
        out.set(b, { feature: shape, center, radius, main, dotted });
      }
      detail = out;
      onReady();
    })
    .catch((e) => {
      detailRetryAt = Date.now() + 60_000;
      console.warn('[globe] detailed coastline unavailable', e);
    })
    .finally(() => {
      detailInflight = false;
    });
}
