// UAE-lens matching — ports of matchCountry / matchNews / anyConstraint.
import { BRIEF } from '../data/uaeData';
import { COUNTRIES } from '../data/countries';
import type { NewsItem } from '../types';

export interface FilterState {
  query: string;
  region: string;
  filters: Record<string, boolean>;
}

function activeFilterKeys(filters: Record<string, boolean>): string[] {
  return Object.keys(filters).filter((k) => filters[k]);
}

/** Does a country pass the active UAE lens (region + search + all active filter tags)? */
export function matchCountry(name: string, state: FilterState): boolean {
  const f = activeFilterKeys(state.filters);
  const q = state.query.trim().toLowerCase();
  const reg = state.region;
  const b = BRIEF[name];

  if (reg !== 'All Regions') {
    if (!COUNTRIES[name] || COUNTRIES[name].region !== reg) return false;
  }
  if (q) {
    const hay = (
      name +
      ' ' +
      (b ? b.situation + ' ' + b.sectors.map((s) => s.k).join(' ') : '')
    ).toLowerCase();
    if (!hay.includes(q)) return false;
  }
  if (f.length) {
    if (!b) return false;
    if (!f.every((k) => b.tags.includes(k))) return false;
  }
  return true;
}

/** Does a news item pass the active UAE lens? */
export function matchNews(n: NewsItem, state: FilterState): boolean {
  const f = activeFilterKeys(state.filters);
  const q = state.query.trim().toLowerCase();
  const reg = state.region;

  if (reg !== 'All Regions') {
    if (!COUNTRIES[n.country] || COUNTRIES[n.country].region !== reg) return false;
  }
  if (q) {
    const hay = (
      n.headline +
      ' ' +
      n.country +
      ' ' +
      n.category +
      ' ' +
      n.sectors.join(' ')
    ).toLowerCase();
    if (!hay.includes(q)) return false;
  }
  if (f.length) {
    if (!f.every((k) => n.tags.includes(k))) return false;
  }
  return true;
}

/** Any active constraint at all? (drives whether the globe dims non-matches) */
export function anyConstraint(state: FilterState): boolean {
  return (
    state.query.trim().length > 0 ||
    state.region !== 'All Regions' ||
    Object.values(state.filters).some(Boolean)
  );
}
