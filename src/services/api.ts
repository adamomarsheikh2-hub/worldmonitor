// Frontend API client — the single seam between the app and the backend.
// Today it only covers the persisted "My List". When real data sources are
// added later, their endpoints (e.g. getCountries / getNews) belong here too.

import type { Agreement, IntelItem, NewsItem, Signal } from '../types';

const BASE = '/api';

export interface CountryData {
  signals: Signal[];
  intelligence: IntelItem[];
  agreements: Agreement[];
}

export interface CountriesResponse {
  countries: Record<string, CountryData>;
  updatedAt: number | null;
}

export interface ListMaps {
  saved: Record<string, true>;
  prio: Record<string, true>;
  notes: Record<string, string>;
}

export interface NewsResponse {
  items: NewsItem[];
  updatedAt: number | null;
}

export interface EconomicsResponse {
  countries: Record<string, Record<string, string>>;
  updatedAt: number | null;
}

/** Live, UAE-lens-scored news feed (empty until the first ingest completes). */
export async function getNews(): Promise<NewsResponse> {
  const res = await fetch(`${BASE}/news`);
  if (!res.ok) throw new Error(`GET /news ${res.status}`);
  return (await res.json()) as NewsResponse;
}

/** Real economic stat overrides per country (World Bank). */
export async function getEconomics(): Promise<EconomicsResponse> {
  const res = await fetch(`${BASE}/economics`);
  if (!res.ok) throw new Error(`GET /economics ${res.status}`);
  return (await res.json()) as EconomicsResponse;
}

/** Per-country dossier feeds (signals, intelligence, agreements) from real news. */
export async function getCountries(): Promise<CountriesResponse> {
  const res = await fetch(`${BASE}/countries`);
  if (!res.ok) throw new Error(`GET /countries ${res.status}`);
  return (await res.json()) as CountriesResponse;
}

export interface SourceState {
  ok: boolean;
  lastOk: number | null;
}

export interface StatusResponse {
  news: SourceState;
  economics: SourceState;
  llm: SourceState & { enabled: boolean };
  updatedAt: number | null;
  refreshing: boolean;
}

/** Live source health from the last ingest cycle. */
export async function getStatus(): Promise<StatusResponse> {
  const res = await fetch(`${BASE}/status`);
  if (!res.ok) throw new Error(`GET /status ${res.status}`);
  return (await res.json()) as StatusResponse;
}

export interface MarkPatch {
  saved?: boolean;
  prio?: boolean;
  note?: string | null;
}

/** Load the persisted My List (bookmarks + high-priority + notes). */
export async function getList(): Promise<ListMaps> {
  const res = await fetch(`${BASE}/list`);
  if (!res.ok) throw new Error(`GET /list ${res.status}`);
  return (await res.json()) as ListMaps;
}

/** Upsert a single item's marks; returns the full, updated maps. */
export async function setMark(id: string, patch: MarkPatch): Promise<ListMaps> {
  const res = await fetch(`${BASE}/list/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  if (!res.ok) throw new Error(`PATCH /list ${res.status}`);
  return (await res.json()) as ListMaps;
}
