// Ingestion orchestrator for the Abu Dhabi Global Intelligence Platform.
// Per cycle, for each monitored jurisdiction it pulls real signals from
// free/keyless sources — Google News (scored through the UAE lens),
// GDELT instability, and legislative/policy feeds — then runs them through the
// WFVI scoring engine and the prediction layer to produce:
//   • per-country WFVI (+ sub-scores, trend, alert level, velocity)
//   • the active alert list
//   • capital-destination + policy-passage predictions
//   • the Flight-Risk-ranked target list
//   • per-country intelligence profiles (policy events, sector mix, exposure)
//   • capital-flow links for the Sankey view
// Held in an in-memory cache refreshed on boot and every 30 min. Headlines +
// scores publish immediately; the LLM pass upgrades top items in the background.
import {
  COUNTRIES,
  COUNTRY_BY_NAME,
  HOME_COUNTRY,
  type WealthProfile,
} from './data/countries';
import { fetchNews } from './providers/googleNews';
import { fetchEconomics } from './providers/worldbank';
import { fetchInstability, type GdeltSignal } from './providers/gdelt';
import { fetchPolicyEvents, type PolicyEvent } from './providers/policy';
import { enrichNews, geminiEnabled } from './providers/gemini';
import { fetchArticleText } from './providers/article';
import { scoreArticle } from './lib/score';
import { buildAgreements, buildIntelligence, buildSignals } from './lib/feeds';
import { computeWfvi, deriveAlerts, type Alert, type WfviResult } from './lib/wfvi';
import {
  predictCapitalDestination,
  predictPolicyPassage,
  buildTargetList,
  type CapitalDestination,
  type PolicyPassage,
  type TargetEntity,
} from './lib/predict';
import type { CountryData, EconStats, NewsItem } from './types';

const PER_COUNTRY = 6;
const TOTAL_CAP = 60;
const REFRESH_MS = 30 * 60 * 1000; // 30 min
const THROTTLE_MS = 500; // politeness delay between fetches
const ENRICH_TOP = 12; // only the top items get an LLM pass
const MAX_NEW_ENRICH = 12; // cap new LLM calls per refresh (free-tier friendly)
const ENRICH_DELAY_MS = 6500; // ~9/min, under the free-tier RPM limit
const ENRICH_CACHE_CAP = 400;

const SIGNAL_TERMS =
  '(acquisition OR merger OR "fund launch" OR raises OR IPO OR relocation OR "family office" OR stake OR "private equity" OR investment)';
const INTEL_TERMS =
  '(regulation OR tax OR license OR licensing OR framework OR "central bank" OR reform OR policy OR authority OR "sovereign wealth")';

const enrichCache = new Map<string, Partial<NewsItem>>();

// ---- Per-country intelligence profile (one bundle the country view reads) --
export interface SectorSlice {
  sector: string;
  pct: number;
}
export interface Exposure {
  outbound: string;
  inbound: string;
  funds: string[];
}
export interface CountryProfile {
  tier: number;
  registry?: string;
  wealth: WealthProfile;
  wfvi: WfviResult | null;
  policyEvents: PolicyEvent[];
  capitalDestination: CapitalDestination | null;
  sectorBreakdown: SectorSlice[];
  exposure: Exposure;
}

export interface FlowLink {
  source: string;
  target: string;
  value: number;
}
export interface TierGroup {
  tier: number;
  label: string;
  countries: {
    name: string;
    region: string;
    wfvi: number;
    alertLevel: string;
    uhnwi: string;
    hnwi: string;
    netFlow: string;
    flowDir: string;
    structures: string[];
  }[];
}

interface IngestCache {
  news: NewsItem[];
  economics: Record<string, EconStats>;
  countries: Record<string, CountryData>;
  wfvi: WfviResult[];
  alerts: Alert[];
  capitalDestinations: CapitalDestination[];
  policyPassage: PolicyPassage[];
  targets: TargetEntity[];
  profiles: Record<string, CountryProfile>;
  flows: FlowLink[];
  tiers: TierGroup[];
  updatedAt: number | null;
}

const cache: IngestCache = {
  news: [],
  economics: {},
  countries: {},
  wfvi: [],
  alerts: [],
  capitalDestinations: [],
  policyPassage: [],
  targets: [],
  profiles: {},
  flows: [],
  tiers: [],
  updatedAt: null,
};

const status = {
  news: { ok: false, lastOk: null as number | null },
  economics: { ok: false, lastOk: null as number | null },
  gdelt: { ok: false, lastOk: null as number | null },
  policy: { ok: false, lastOk: null as number | null },
  llm: { enabled: false, ok: false, lastOk: null as number | null },
};

let refreshing = false;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Live-update pub/sub (drives the SSE stream). Listeners are notified whenever
// the cache publishes fresh WFVI / alerts.
type Listener = (snap: ReturnType<typeof getLiveSnapshot>) => void;
const listeners = new Set<Listener>();
export function subscribe(cb: Listener): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}
function emit(): void {
  const snap = getLiveSnapshot();
  for (const l of listeners) {
    try {
      l(snap);
    } catch {
      /* ignore listener errors */
    }
  }
}

// Curated Abu Dhabi exposure snapshots (spec §7.1 — sovereign-fund footprint).
// Free sources don't expose fund-level allocations, so these are illustrative.
const EXPOSURE: Record<string, Exposure> = {
  'United Kingdom': { outbound: 'ADIA & Mubadala hold major UK real-estate and infra positions', inbound: 'UK family offices expanding into ADGM', funds: ['ADIA', 'Mubadala'] },
  'United States of America': { outbound: 'Mubadala & ADQ active in US tech, PE and credit', inbound: 'US managers raising Gulf capital', funds: ['Mubadala', 'ADQ', 'ADIA'] },
  China: { outbound: 'Mubadala China growth and tech exposure', inbound: 'Chinese family offices opening ADGM entities', funds: ['Mubadala', 'ADIA'] },
  India: { outbound: 'ADIA & Mubadala backing Indian infra, retail and fintech', inbound: 'Indian promoters via GIFT City–DIFC corridor', funds: ['ADIA', 'Mubadala'] },
  Singapore: { outbound: 'Co-investment with Temasek / GIC', inbound: 'APAC family offices dual-basing in ADGM', funds: ['Mubadala', 'ADQ'] },
  France: { outbound: 'Mubadala & ADIA in French infra and luxury', inbound: 'French UHNWIs exploring UAE residency', funds: ['Mubadala', 'ADIA'] },
  Germany: { outbound: 'ADIA industrial and real-estate positions', inbound: 'Mittelstand family offices reviewing UAE domicile', funds: ['ADIA'] },
  Switzerland: { outbound: 'Private-bank mandates and co-investment', inbound: 'Swiss wealth managers serving UAE clients', funds: ['ADIA', 'Mubadala'] },
};
function exposureFor(country: string): Exposure {
  return (
    EXPOSURE[country] ?? {
      outbound: 'Selective sovereign-fund exposure',
      inbound: 'Monitoring for ADGM / DIFC expansion',
      funds: ['ADIA', 'Mubadala', 'ADQ'],
    }
  );
}

function sectorBreakdown(items: NewsItem[]): SectorSlice[] {
  const tally = new Map<string, number>();
  for (const n of items) {
    const s = n.sectors[0] ?? 'Finance';
    tally.set(s, (tally.get(s) ?? 0) + 1);
  }
  const total = [...tally.values()].reduce((a, b) => a + b, 0) || 1;
  return [...tally.entries()]
    .map(([sector, n]) => ({ sector, pct: Math.round((n / total) * 100) }))
    .sort((a, b) => b.pct - a.pct)
    .slice(0, 6);
}

const TIER_LABELS: Record<number, string> = {
  0: 'Home Base — Abu Dhabi / UAE',
  1: 'Tier 1 — Primary Outflow Markets',
  2: 'Tier 2 — Competitor Hubs',
  3: 'Tier 3 — SPV / Foundation Jurisdictions',
};

function buildTiers(results: WfviResult[]): TierGroup[] {
  const byCountry = new Map(results.map((r) => [r.country, r]));
  const groups = new Map<number, TierGroup>();
  for (const c of COUNTRIES) {
    const r = byCountry.get(c.name);
    const g = groups.get(c.tier) ?? { tier: c.tier, label: TIER_LABELS[c.tier] ?? `Tier ${c.tier}`, countries: [] };
    g.countries.push({
      name: c.name,
      region: c.region,
      wfvi: r?.wfvi ?? 0,
      alertLevel: r?.alertLevel ?? 'Low',
      uhnwi: c.wealth.uhnwi,
      hnwi: c.wealth.hnwi,
      netFlow: c.wealth.netFlow,
      flowDir: c.wealth.flowDir,
      structures: c.wealth.structures,
    });
    groups.set(c.tier, g);
  }
  for (const g of groups.values()) g.countries.sort((a, b) => b.wfvi - a.wfvi);
  return [...groups.values()].sort((a, b) => a.tier - b.tier);
}

function buildFlows(results: WfviResult[], destinations: CapitalDestination[]): FlowLink[] {
  const links: FlowLink[] = [];
  const wByCountry = new Map(results.map((r) => [r.country, r]));
  for (const d of destinations) {
    const cfg = COUNTRY_BY_NAME[d.origin];
    const r = wByCountry.get(d.origin);
    if (!cfg || !r) continue;
    if (cfg.wealth.flowDir !== 'outflow') continue;
    const scale = Math.max(1, cfg.wealth.flowMagnitude / 1000); // ~k millionaires
    for (const dest of d.destinations.slice(0, 3)) {
      links.push({
        source: d.origin,
        target: dest.name,
        value: Math.round(scale * dest.probability * (r.wfvi / 100)),
      });
    }
  }
  return links.filter((l) => l.value > 0);
}

async function refresh(): Promise<void> {
  if (refreshing) return;
  refreshing = true;
  const collected: NewsItem[] = [];
  const economics: Record<string, EconStats> = {};
  const countryData: Record<string, CountryData> = {};
  const profiles: Record<string, CountryProfile> = {};
  const wfviResults: WfviResult[] = [];
  const capitalDestinations: CapitalDestination[] = [];
  const allPolicyEvents: PolicyEvent[] = [];
  const now = Date.now();

  let gdeltOk = false;
  let policyOk = false;

  try {
    for (const c of COUNTRIES) {
      // --- News (scored) ---
      let scoredAll: NewsItem[] = [];
      try {
        const raw = await fetchNews(c.query);
        scoredAll = raw.map((a) => scoreArticle(a, c.name)).sort((a, b) => b.score - a.score);
        collected.push(...scoredAll.slice(0, PER_COUNTRY));
      } catch (err) {
        console.error(`[ingest] news failed for ${c.name}`, err);
      }
      await sleep(THROTTLE_MS);

      // --- GDELT instability (Macro Stability sub-score) ---
      let gdelt: GdeltSignal | null = null;
      try {
        gdelt = await fetchInstability(c.term);
        if (gdelt) gdeltOk = true;
      } catch (err) {
        console.error(`[ingest] gdelt failed for ${c.name}`, err);
      }
      await sleep(THROTTLE_MS);

      // --- Policy / legislative events (Policy Risk sub-score) ---
      let policyEvents: PolicyEvent[] = [];
      try {
        policyEvents = await fetchPolicyEvents(c);
        if (policyEvents.length > 0) policyOk = true;
        allPolicyEvents.push(...policyEvents);
      } catch (err) {
        console.error(`[ingest] policy failed for ${c.name}`, err);
      }
      await sleep(THROTTLE_MS);

      // --- WFVI ---
      const wfvi = computeWfvi(c, scoredAll.slice(0, 24), policyEvents, gdelt, now);
      wfviResults.push(wfvi);

      // --- Capital destination prediction (for outflow / elevated countries) ---
      let capDest: CapitalDestination | null = null;
      if (c.wealth.flowDir === 'outflow' || wfvi.wfvi >= 55) {
        capDest = predictCapitalDestination(c.name);
        capitalDestinations.push(capDest);
      }

      // --- Per-country dossier (signals / intelligence / agreements) ---
      // Runs for every monitored jurisdiction so each opens with live feeds.
      try {
        const sig = await fetchNews(`${c.term} ${SIGNAL_TERMS}`);
        await sleep(THROTTLE_MS);
        const intel = await fetchNews(`${c.term} ${INTEL_TERMS}`);
        countryData[c.name] = {
          signals: buildSignals(sig),
          intelligence: buildIntelligence(intel),
          agreements: buildAgreements(scoredAll),
        };
      } catch (err) {
        console.error(`[ingest] dossier failed for ${c.name}`, err);
        countryData[c.name] = {
          signals: buildSignals([]),
          intelligence: buildIntelligence([]),
          agreements: buildAgreements(scoredAll),
        };
      }

      // --- Economics ---
      try {
        economics[c.name] = await fetchEconomics(c.iso3);
      } catch (err) {
        console.error(`[ingest] economics failed for ${c.name}`, err);
      }

      // --- Assemble the country profile ---
      profiles[c.name] = {
        tier: c.tier,
        registry: c.registry,
        wealth: c.wealth,
        wfvi,
        policyEvents,
        capitalDestination: capDest,
        sectorBreakdown: sectorBreakdown(scoredAll.slice(0, 30)),
        exposure: exposureFor(c.name),
      };

      await sleep(THROTTLE_MS);
    }

    // --- Global news feed: dedupe, rank, cap ---
    const byId = new Map<string, NewsItem>();
    for (const item of collected) {
      const existing = byId.get(item.id);
      if (!existing || item.score > existing.score) byId.set(item.id, item);
    }
    const news = [...byId.values()].sort((a, b) => b.score - a.score).slice(0, TOTAL_CAP);

    // --- Derived intelligence ---
    const alerts = deriveAlerts(wfviResults, now);
    const policyPassage = predictPolicyPassage(allPolicyEvents);
    const targets = buildTargetList(wfviResults);
    const tiers = buildTiers(wfviResults);
    const flows = buildFlows(wfviResults, capitalDestinations);

    // --- Source health ---
    status.news.ok = news.length > 0;
    if (status.news.ok) status.news.lastOk = now;
    const econOk = Object.values(economics).some((e) => Object.keys(e).length > 0);
    status.economics.ok = econOk;
    if (econOk) status.economics.lastOk = now;
    status.gdelt.ok = gdeltOk;
    if (gdeltOk) status.gdelt.lastOk = now;
    status.policy.ok = policyOk;
    if (policyOk) status.policy.lastOk = now;

    // --- Apply cached enrichment, then PUBLISH ---
    for (const item of news) {
      const patch = enrichCache.get(item.id);
      if (patch) Object.assign(item, patch);
    }
    if (news.length > 0) cache.news = news;
    if (Object.keys(economics).length > 0) cache.economics = economics;
    if (Object.keys(countryData).length > 0) cache.countries = countryData;
    cache.wfvi = wfviResults.sort((a, b) => b.wfvi - a.wfvi);
    cache.alerts = alerts;
    // Ordered by how much capital is actually in motion (origin outflow size),
    // not by how much of it flows to Abu Dhabi.
    cache.capitalDestinations = capitalDestinations.sort((a, b) => {
      const am = COUNTRY_BY_NAME[a.origin]?.wealth.flowMagnitude ?? 0;
      const bm = COUNTRY_BY_NAME[b.origin]?.wealth.flowMagnitude ?? 0;
      return bm - am;
    });
    cache.policyPassage = policyPassage;
    cache.targets = targets;
    cache.profiles = profiles;
    cache.flows = flows;
    cache.tiers = tiers;
    cache.updatedAt = now;
    console.log(
      `[ingest] published ${cache.news.length} news · WFVI for ${wfviResults.length} countries · ${alerts.length} alerts · ${targets.length} targets`,
    );
    emit();

    // --- Background LLM enrichment of top news ---
    status.llm.enabled = geminiEnabled();
    if (geminiEnabled()) {
      let enriched = 0;
      let withBody = 0;
      for (const item of news.slice(0, ENRICH_TOP)) {
        if (enrichCache.has(item.id)) continue;
        if (enriched >= MAX_NEW_ENRICH) break;
        const articleText = item.url ? await fetchArticleText(item.url) : null;
        if (articleText) withBody += 1;
        const patch = await enrichNews(item, articleText);
        if (patch) {
          enrichCache.set(item.id, patch);
          Object.assign(item, patch);
          enriched += 1;
          status.llm.ok = true;
          status.llm.lastOk = Date.now();
        }
        await sleep(ENRICH_DELAY_MS);
      }
      if (enrichCache.size > 0) status.llm.ok = true;
      while (enrichCache.size > ENRICH_CACHE_CAP) {
        const oldest = enrichCache.keys().next().value;
        if (oldest === undefined) break;
        enrichCache.delete(oldest);
      }
      if (enriched > 0) {
        cache.updatedAt = Date.now();
        console.log(`[ingest] enriched ${enriched} items (${withBody} with article body)`);
        emit();
      }
    }
  } finally {
    refreshing = false;
  }
}

export function startIngestion(): void {
  refresh().catch((err) => console.error('[ingest] initial refresh failed', err));
  setInterval(() => {
    refresh().catch((err) => console.error('[ingest] scheduled refresh failed', err));
  }, REFRESH_MS);
}

// ---- Getters (API surface) ---------------------------------------------
export function getNews() {
  return { items: cache.news, updatedAt: cache.updatedAt };
}
export function getEconomics() {
  return { countries: cache.economics, updatedAt: cache.updatedAt };
}
export function getCountries() {
  return { countries: cache.countries, updatedAt: cache.updatedAt };
}
export function getWfvi() {
  return { countries: cache.wfvi, home: HOME_COUNTRY, updatedAt: cache.updatedAt };
}
export function getAlerts() {
  return { alerts: cache.alerts, updatedAt: cache.updatedAt };
}
export function getPredictions() {
  return {
    capitalDestinations: cache.capitalDestinations,
    policyPassage: cache.policyPassage,
    updatedAt: cache.updatedAt,
  };
}
export function getTargets() {
  return { targets: cache.targets, updatedAt: cache.updatedAt };
}
export function getProfiles() {
  return { profiles: cache.profiles, updatedAt: cache.updatedAt };
}
export function getTiers() {
  return { tiers: cache.tiers, updatedAt: cache.updatedAt };
}
export function getFlows() {
  return { links: cache.flows, updatedAt: cache.updatedAt };
}
export function getStatus() {
  return {
    news: status.news,
    economics: status.economics,
    gdelt: status.gdelt,
    policy: status.policy,
    llm: status.llm,
    updatedAt: cache.updatedAt,
    refreshing,
  };
}

/** Snapshot used to seed WebSocket clients + push on each refresh. */
export function getLiveSnapshot() {
  return {
    wfvi: cache.wfvi,
    alerts: cache.alerts,
    updatedAt: cache.updatedAt,
  };
}
