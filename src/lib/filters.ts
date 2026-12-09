// Search / region / signal-lens matching for the globe and the news feed.
import type { NewsItem } from '../types';

export interface FilterState {
  query: string;
  region: string;
  filters: Record<string, boolean>;
}

export const ALL_REGIONS = 'All Regions';
export const REGIONS: string[] = [ALL_REGIONS, 'Africa', 'Americas', 'Asia', 'Europe', 'Oceania'];

/** Resolves a country name to its world region (from the live country index). */
export type RegionOf = (countryName: string) => string | undefined;

function activeFilterKeys(filters: Record<string, boolean>): string[] {
  return Object.keys(filters).filter((k) => filters[k]);
}

/** Does a country pass the active region + search constraints? (Signal-lens tags apply to news only.) */
export function matchCountry(name: string, region: string | undefined, state: FilterState): boolean {
  if (state.region !== ALL_REGIONS && region !== state.region) return false;
  const q = state.query.trim().toLowerCase();
  if (q && !name.toLowerCase().includes(q)) return false;
  return true;
}

/** Does a news item pass the active region + search + signal-lens filters? */
export function matchNews(n: NewsItem, state: FilterState, regionOf?: RegionOf): boolean {
  const f = activeFilterKeys(state.filters);
  const q = state.query.trim().toLowerCase();

  if (state.region !== ALL_REGIONS && regionOf && regionOf(n.country) !== state.region) return false;
  if (q) {
    const hay = `${n.headline} ${n.country} ${n.category} ${n.sectors.join(' ')}`.toLowerCase();
    if (!hay.includes(q)) return false;
  }
  if (f.length && !f.every((k) => n.tags.includes(k))) return false;
  return true;
}

/** Any active constraint at all? */
export function anyConstraint(state: FilterState): boolean {
  return (
    state.query.trim().length > 0 ||
    state.region !== ALL_REGIONS ||
    Object.values(state.filters).some(Boolean)
  );
}

/** Region/search constraints that affect the globe (signal-lens tags don't). */
export function globeConstraint(state: FilterState): boolean {
  return state.query.trim().length > 0 || state.region !== ALL_REGIONS;
}
