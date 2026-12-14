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

/** Live, rule-scored news feed (empty until the first ingest completes). */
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
  publishers?: SourceState;
  economics: SourceState;
  gdelt?: SourceState;
  policy?: SourceState;
  llm: SourceState & { enabled: boolean; remaining?: number; limit?: number; model?: string | null };
  scoring?: {
    methodVersion: string;
    lastRun: number | null;
    gdacs?: { ok: boolean; lastOk: number | null };
    ucdp?: { countries: number; coverage: string; builtAt: number } | null;
  };
  updatedAt: number | null;
  refreshing: boolean;
}

// ---- WFVI intelligence ----
export type AlertLevel = 'Low' | 'Medium' | 'High' | 'Critical';

export interface SubScores {
  policyRisk: number;
  socialSentiment: number;
  corporateRestructuring: number;
  macroStability: number;
}

export interface WfviResult {
  country: string;
  tier: number;
  wfvi: number;
  previous: number | null;
  delta: number;
  alertLevel: AlertLevel;
  velocityTriggered: boolean;
  sub: SubScores;
  weights: SubScores;
  justification: string;
  drivers: string[];
  trend: number[];
}

export interface WfviResponse {
  countries: WfviResult[];
  home: string;
  updatedAt: number | null;
}

export interface Alert {
  id: string;
  country: string;
  tier: number;
  level: Exclude<AlertLevel, 'Low'>;
  wfvi: number;
  delta: number;
  velocity: boolean;
  justification: string;
  ts: number;
}

export interface AlertsResponse {
  alerts: Alert[];
  updatedAt: number | null;
}

export interface PolicyPassage {
  country: string;
  title: string;
  policyType: string;
  /** Stage as reported: Proposed / Committee / Unclear. */
  stage?: string;
  source?: string;
  url?: string;
  publishedMs?: number;
  /** Always null now: no passage model exists. */
  probability: number | null;
  estimatedEnactment: string | null;
}
export interface PredictionsResponse {
  policyPassage: PolicyPassage[];
  updatedAt: number | null;
}

export interface PolicyEvent {
  country: string;
  date: string;
  publishedMs: number;
  source: string;
  title: string;
  url?: string;
  policyType: string;
  severity: string;
  segment: string;
  /** Always null now: no passage model exists. */
  passageProb: number | null;
  riskDelta: number;
}
export interface WealthProfile {
  uhnwi: string;
  hnwi: string;
  netFlow: string;
  flowDir: string;
  flowMagnitude: number;
  structures: string[];
}
export interface CountryProfile {
  tier: number;
  registry?: string;
  wealth: WealthProfile;
  wfvi: WfviResult | null;
  policyEvents: PolicyEvent[];
  sectorBreakdown: { sector: string; pct: number }[];
  exposure: { outbound: string; inbound: string; funds: string[] };
}
export interface ProfilesResponse {
  profiles: Record<string, CountryProfile>;
  updatedAt: number | null;
}

export interface TierCountry {
  name: string;
  region: string;
  wfvi: number;
  alertLevel: string;
  uhnwi: string;
  hnwi: string;
  netFlow: string;
  flowDir: string;
  structures: string[];
}
export interface TierGroup {
  tier: number;
  label: string;
  countries: TierCountry[];
}
export interface TiersResponse {
  tiers: TierGroup[];
  updatedAt: number | null;
}

async function getJSON<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`);
  if (!res.ok) throw new Error(`GET ${path} ${res.status}`);
  return (await res.json()) as T;
}

export const getWfvi = () => getJSON<WfviResponse>('/wfvi');
export const getAlerts = () => getJSON<AlertsResponse>('/alerts');
export const getPredictions = () => getJSON<PredictionsResponse>('/predictions');
export const getProfiles = () => getJSON<ProfilesResponse>('/profiles');
export const getTiers = () => getJSON<TiersResponse>('/tiers');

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
