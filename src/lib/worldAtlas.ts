// Shared world-atlas loader. Parsed features are cached in a module variable
// so the dashboard globe can build synchronously once the intro has loaded it
// (no second fetch, no async gap → no flash on the intro→monitor handoff).
import { feature } from 'topojson-client';
import { geoCircle } from 'd3';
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
async function fetchAtlas(): Promise<any> {
  const waits = [1000, 3000, 8000];
  for (let i = 0; ; i++) {
    try {
      const r = await fetch('/countries-110m.json');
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
  inflight = fetchAtlas()
    .then((w: any) => {
      const shapes = (feature(w, w.objects.countries) as any).features as CountryFeature[];
      // Microstates the atlas has no shape for: a small disc each (about 60 km).
      const have = new Set(shapes.map((f) => String(f.id)));
      const discs: CountryFeature[] = MICROSTATES.filter(([id]) => !have.has(id)).map(([id, name, lon, lat]) => ({
        type: 'Feature',
        id,
        properties: { name, micro: true },
        geometry: geoCircle().center([lon, lat]).radius(0.55)(),
      }));
      cache = [...shapes, ...discs];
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
