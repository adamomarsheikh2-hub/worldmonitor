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
  economics: SourceState;
  gdelt?: SourceState;
  policy?: SourceState;
  llm: SourceState & { enabled: boolean; remaining?: number; limit?: number; model?: string | null };
  updatedAt: number | null;
  refreshing: boolean;
}

// ---- Wealth-flow intelligence ----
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

export interface DestinationShare {
  name: string;
  probability: number;
}
export interface CapitalDestination {
  origin: string;
  destinations: DestinationShare[];
  abuDhabi: { probability: number; rank: number };
}
export interface PolicyPassage {
  country: string;
  title: string;
  policyType: string;
  probability: number;
  estimatedEnactment: string;
}
export interface PredictionsResponse {
  capitalDestinations: CapitalDestination[];
  policyPassage: PolicyPassage[];
  updatedAt: number | null;
}

export interface TargetEntity {
  name: string;
  type: string;
  country: string;
  tier: number;
  flightRisk: number;
  expansionPropensity: number;
  note: string;
}
export interface TargetsResponse {
  targets: TargetEntity[];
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
  passageProb: number;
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
  capitalDestination: CapitalDestination | null;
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

export interface FlowLink {
  source: string;
  target: string;
  value: number;
}
export interface FlowsResponse {
  links: FlowLink[];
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
export const getTargets = () => getJSON<TargetsResponse>('/targets');
export const getProfiles = () => getJSON<ProfilesResponse>('/profiles');
export const getTiers = () => getJSON<TiersResponse>('/tiers');
export const getFlows = () => getJSON<FlowsResponse>('/flows');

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
