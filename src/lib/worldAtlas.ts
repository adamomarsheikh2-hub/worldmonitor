// Shared world-atlas loader. Parsed features are cached in a module variable
// so the dashboard globe can build synchronously once the intro has loaded it
// (no second fetch, no async gap → no flash on the intro→monitor handoff).
import { feature } from 'topojson-client';

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface CountryFeature {
  type: 'Feature';
  properties: { name: string };
  geometry: unknown;
}

let cache: CountryFeature[] | null = null;
let inflight: Promise<CountryFeature[]> | null = null;

/** Synchronous access — non-null once loaded. */
export function worldFeatures(): CountryFeature[] | null {
  return cache;
}

/** Fetch + parse once; subsequent calls resolve from cache. */
export function loadWorldFeatures(): Promise<CountryFeature[]> {
  if (cache) return Promise.resolve(cache);
  if (inflight) return inflight;
  inflight = fetch('/countries-110m.json')
    .then((r) => r.json())
    .then((w: any) => {
      cache = (feature(w, w.objects.countries) as any).features as CountryFeature[];
      return cache;
    });
  return inflight;
}
