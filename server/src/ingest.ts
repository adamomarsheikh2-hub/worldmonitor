// Ingestion orchestrator for the WFVI intelligence layer.
// Per cycle, for each monitored jurisdiction it pulls real signals from
// free/keyless sources — Google News (rule-scored),
// GDELT instability, and legislative/policy feeds — then runs them through the
// WFVI scoring engine and the prediction layer to produce:
//   • per-country WFVI (+ sub-scores, trend, alert level, velocity)
//   • the active alert list
//   • policy-passage predictions
//   • per-country intelligence profiles (policy events, sector mix)
// Startup order: publisher RSS feeds publish within seconds (fast start), then
// jurisdictions are ingested a few at a time and published one by one. GDELT runs
// in its own slow lane. The LLM pass enriches top items from retrieved text in
// the background. The last state is saved to the KV store and restored at boot.
// Refreshed every 30 min (publisher feeds every 10) while the site is in use.
import {
  COUNTRIES,
  HOME_COUNTRY,
  type WealthProfile,
} from './data/countries';
import { fetchNews } from './providers/googleNews';
import { fetchPublisherFeeds, publisherFeedStatus, type PublisherItem } from './providers/rss';
import { fetchEconomics } from './providers/worldbank';
import { fetchInstability, type GdeltSignal } from './providers/gdelt';
import { fetchPolicyEvents, type PolicyEvent } from './providers/policy';
import { enrichNews, analysisEnabled, canEnrich } from './providers/analysis';
import { llmInfo, llmRemaining } from './providers/llm';
import { fetchArticleText } from './providers/article';
import { relTime, scoreArticle } from './lib/score';
import { buildAgreements, buildIntelligence, buildSignals } from './lib/feeds';
import { computeWfvi, deriveAlerts, type Alert, type WfviResult } from './lib/wfvi';
import { predictPolicyPassage, type PolicyPassage } from './lib/predict';
import type { CountryData, EconStats, NewsItem } from './types';
import { onWake, whileActive } from './activity';
import { BY_ISO3 } from './world/countryIndex';
import { tagCountries } from './world/geotag';
import { kvGet, kvSet } from './world/persist';
import { ingestItems, pipelineStatus } from './scoring/pipeline';
import { extractStatus } from './scoring/extract';
import { scorerStatus } from './scoring/scorer';
import { gdacsStatus } from './scoring/gdacs';
import { baselineStatus } from './scoring/baseline';

const PER_COUNTRY = 6;
const TOTAL_CAP = 80;
const COUNTRY_CONCURRENCY = 3; // WFVI jurisdictions ingested in parallel
const ENRICH_CONCURRENCY = 3; // LLM enrichment workers
const PUBLISHER_REFRESH_MS = 10 * 60 * 1000;
const PUBLISHER_KEEP = 120;
const PUBLISHER_SLOTS = 30; // of TOTAL_CAP, kept for publisher items so ingest scores can't crowd them out
const REFRESH_MS = 30 * 60 * 1000; // 30 min
// Every item in the feed gets an AI pass (paid model, no per-refresh cap). The
// only limit is the daily spending guard (OPENROUTER_DAILY_LIMIT in llm.ts), of
// which 30% is kept back for briefs, chat and stock notes.
const enrichReserve = () => Math.max(15, Math.round(llmInfo().limit * 0.3));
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
export interface CountryProfile {
  tier: number;
  registry?: string;
  wealth: WealthProfile;
  wfvi: WfviResult | null;
  policyEvents: PolicyEvent[];
  sectorBreakdown: SectorSlice[];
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
  policyPassage: PolicyPassage[];
  profiles: Record<string, CountryProfile>;
  tiers: TierGroup[];
  updatedAt: number | null;
}

const cache: IngestCache = {
  news: [],
  economics: {},
  countries: {},
  wfvi: [],
  alerts: [],
  policyPassage: [],
  profiles: {},
  tiers: [],
  updatedAt: null,
};

const status = {
  news: { ok: false, lastOk: null as number | null },
  publishers: { ok: false, lastOk: null as number | null },
  economics: { ok: false, lastOk: null as number | null },
  gdelt: { ok: false, lastOk: null as number | null },
  policy: { ok: false, lastOk: null as number | null },
  llm: { enabled: false, ok: false, lastOk: null as number | null },
};

let refreshing = false;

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
  0: 'Tier 0 — Gulf Inflow Hub',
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

// ---- Fast start: publisher RSS ------------------------------------------
// Official publisher feeds (providers/rss.ts) arrive in well under a second, so
// they are published first and the rail is never empty while the slower
// per-country ingest runs. Each item keeps its publisher, URL, publication time
// and retrieval time.
let publisherNews: NewsItem[] = [];
let ingestNews: NewsItem[] = [];
let publishersRunning = false;

function publisherToNews(p: PublisherItem): NewsItem {
  const iso = tagCountries(`${p.title} ${p.summary}`)[0];
  const country = (iso && BY_ISO3[iso]?.name) || 'World';
  const item = scoreArticle(
    {
      title: p.title,
      source: p.publisher,
      url: p.url,
      publishedMs: p.publishedMs,
      retrievedMs: p.retrievedMs,
      provider: p.provider,
      summary: p.summary,
    },
    country,
  );
  // The publisher's own summary is retrieved text, not generated.
  if (p.summary) item.summary = p.summary;
  return item;
}

/**
 * Merge ingest + publisher items, dedupe, rank, cap, and re-apply cached AI
 * enrichment. Publisher items get a reserved share of the feed (filled by any
 * unused ingest slots and vice versa) so the higher-scoring per-country items
 * don't push the official publisher feeds out entirely.
 */
function rankNews(): NewsItem[] {
  const dedupe = (items: NewsItem[]) => {
    const byId = new Map<string, NewsItem>();
    for (const item of items) {
      const existing = byId.get(item.id);
      if (!existing || item.score > existing.score) byId.set(item.id, item);
    }
    return [...byId.values()].sort((a, b) => b.score - a.score);
  };
  const pub = dedupe(publisherNews);
  const pubIds = new Set(pub.map((n) => n.id));
  const ing = dedupe(ingestNews).filter((n) => !pubIds.has(n.id));
  const pubTake = Math.min(pub.length, Math.max(PUBLISHER_SLOTS, TOTAL_CAP - ing.length));
  const ingTake = Math.min(ing.length, TOTAL_CAP - pubTake);
  const news = [...pub.slice(0, pubTake), ...ing.slice(0, ingTake)].sort((a, b) => b.score - a.score);
  for (const item of news) {
    const patch = enrichCache.get(item.id);
    if (patch) Object.assign(item, patch);
  }
  return news;
}

async function refreshPublishers(): Promise<void> {
  if (publishersRunning) return;
  publishersRunning = true;
  try {
    const raw = await fetchPublisherFeeds();
    if (raw.length === 0) {
      status.publishers.ok = false;
      return;
    }
    // Every publisher item also goes into the events table for scoring.
    ingestItems(
      raw.map((r) => ({ title: r.title, url: r.url, source: r.publisher, publishedMs: r.publishedMs })),
      'publisher',
    ).catch((err) => console.error('[ingest] publisher event ingest failed', (err as Error).message));
    publisherNews = raw
      .sort((a, b) => b.publishedMs - a.publishedMs)
      .slice(0, PUBLISHER_KEEP)
      .map(publisherToNews);
    status.publishers.ok = true;
    status.publishers.lastOk = Date.now();
    cache.news = rankNews();
    status.news.ok = cache.news.length > 0;
    if (status.news.ok) status.news.lastOk = Date.now();
    cache.updatedAt ??= Date.now();
    console.log(`[ingest] fast start: ${publisherNews.length} publisher items from ${new Set(raw.map((r) => r.publisher)).size} feeds`);
    emit();
    schedulePersist();
    void enrichPending();
  } catch (err) {
    console.error('[ingest] publisher feeds failed', err);
  } finally {
    publishersRunning = false;
  }
}

// ---- LLM enrichment queue ---------------------------------------------------
// Runs after every publish (fast start, each ingest cycle) over every feed item
// that has retrieved text to ground a summary in. A few workers in parallel;
// pacing and the daily budget are enforced by providers/llm.ts.
let enriching = false;
const attempted = new Set<string>();

async function enrichPending(): Promise<void> {
  status.llm.enabled = analysisEnabled();
  if (enriching || !analysisEnabled()) return;
  enriching = true;
  let enriched = 0;
  let withBody = 0;
  try {
    const queue = cache.news.filter((n) => !enrichCache.has(n.id) && !attempted.has(n.id));
    const worker = async () => {
      while (queue.length && llmRemaining() > enrichReserve()) {
        const item = queue.shift()!;
        attempted.add(item.id);
        const articleText = item.url ? await fetchArticleText(item.url) : null;
        if (!canEnrich(item, articleText)) continue; // nothing retrieved to summarise: skip, spend nothing
        if (articleText) withBody += 1;
        const patch = await enrichNews(item, articleText);
        if (!patch) continue;
        enrichCache.set(item.id, patch);
        for (const n of cache.news) if (n.id === item.id) Object.assign(n, patch);
        enriched += 1;
        status.llm.ok = true;
        status.llm.lastOk = Date.now();
      }
    };
    await Promise.all(Array.from({ length: ENRICH_CONCURRENCY }, worker));
    while (enrichCache.size > ENRICH_CACHE_CAP) {
      const oldest = enrichCache.keys().next().value;
      if (oldest === undefined) break;
      enrichCache.delete(oldest);
    }
    if (attempted.size > 3000) attempted.clear();
    if (enrichCache.size > 0) status.llm.ok = true;
    if (enriched > 0) {
      cache.updatedAt = Date.now();
      console.log(`[ingest] enriched ${enriched} items (${withBody} from article text, ${enriched - withBody} from publisher summaries)`);
      emit();
      schedulePersist();
    }
  } catch (err) {
    console.error('[ingest] enrichment failed', err);
  } finally {
    enriching = false;
  }
}

// ---- GDELT lane ---------------------------------------------------------------
// GDELT asks for <= 1 request / 5s and often rate-limits, so it never blocks a
// publish: it runs on its own after each ingest cycle and its readings feed the
// Macro Stability sub-score on the next cycle.
const gdeltCache = new Map<string, GdeltSignal>();
let gdeltRunning = false;

async function refreshGdelt(): Promise<void> {
  if (gdeltRunning) return;
  gdeltRunning = true;
  let ok = false;
  try {
    for (const c of COUNTRIES) {
      try {
        const g = await fetchInstability(c.term); // throttled inside the provider
        if (g) {
          gdeltCache.set(c.name, g);
          ok = true;
        }
      } catch (err) {
        console.error(`[ingest] gdelt failed for ${c.name}`, err);
      }
    }
    status.gdelt.ok = ok;
    if (ok) status.gdelt.lastOk = Date.now();
  } finally {
    gdeltRunning = false;
  }
}

// ---- Per-country ingest --------------------------------------------------------
interface CountryResult {
  news: NewsItem[];
  wfvi: WfviResult;
  policyEvents: PolicyEvent[];
  dossier: CountryData;
  econ: EconStats | null;
  profile: CountryProfile;
}

async function ingestCountry(c: (typeof COUNTRIES)[number], now: number): Promise<CountryResult> {
  // --- News (scored) ---
  let scoredAll: NewsItem[] = [];
  try {
    const raw = await fetchNews(c.query);
    scoredAll = raw.map((a) => scoreArticle(a, c.name)).sort((a, b) => b.score - a.score);
  } catch (err) {
    console.error(`[ingest] news failed for ${c.name}`, err);
  }

  // --- Policy / legislative events (Policy Risk sub-score) ---
  let policyEvents: PolicyEvent[] = [];
  try {
    policyEvents = await fetchPolicyEvents(c);
  } catch (err) {
    console.error(`[ingest] policy failed for ${c.name}`, err);
  }

  // --- WFVI (GDELT reading from the background lane, if it has one yet) ---
  const wfvi = computeWfvi(c, scoredAll.slice(0, 24), policyEvents, gdeltCache.get(c.name) ?? null, now);

  // --- Per-country dossier (signals / intelligence / agreements) ---
  let dossier: CountryData;
  try {
    const [sig, intel] = await Promise.all([fetchNews(`${c.term} ${SIGNAL_TERMS}`), fetchNews(`${c.term} ${INTEL_TERMS}`)]);
    dossier = {
      signals: buildSignals(sig),
      intelligence: buildIntelligence(intel),
      agreements: buildAgreements(scoredAll),
    };
  } catch (err) {
    console.error(`[ingest] dossier failed for ${c.name}`, err);
    dossier = { signals: buildSignals([]), intelligence: buildIntelligence([]), agreements: buildAgreements(scoredAll) };
  }

  // --- Economics ---
  let econ: EconStats | null = null;
  try {
    econ = await fetchEconomics(c.iso3);
  } catch (err) {
    console.error(`[ingest] economics failed for ${c.name}`, err);
  }

  return {
    news: scoredAll.slice(0, PER_COUNTRY),
    wfvi,
    policyEvents,
    dossier,
    econ,
    profile: {
      tier: c.tier,
      registry: c.registry,
      wealth: c.wealth,
      wfvi,
      policyEvents,
      sectorBreakdown: sectorBreakdown(scoredAll.slice(0, 30)),
    },
  };
}

async function refresh(): Promise<void> {
  if (refreshing) return;
  refreshing = true;
  const collected: NewsItem[] = [];
  const wfviResults: WfviResult[] = [];
  const allPolicyEvents: PolicyEvent[] = [];
  const now = Date.now();
  let policyOk = false;
  let econOk = false;

  try {
    // A few jurisdictions at a time; each is published the moment it is done.
    const queue = [...COUNTRIES];
    const worker = async () => {
      for (let c = queue.shift(); c; c = queue.shift()) {
        const r = await ingestCountry(c, now);
        collected.push(...r.news);
        wfviResults.push(r.wfvi);
        allPolicyEvents.push(...r.policyEvents);
        if (r.policyEvents.length > 0) policyOk = true;
        cache.countries[c.name] = r.dossier;
        if (r.econ && Object.keys(r.econ).length > 0) {
          cache.economics[c.name] = r.econ;
          econOk = true;
        }
        cache.profiles[c.name] = r.profile;
        cache.wfvi = [...cache.wfvi.filter((w) => w.country !== c.name), r.wfvi].sort((a, b) => b.wfvi - a.wfvi);
        emit();
      }
    };
    await Promise.all(Array.from({ length: COUNTRY_CONCURRENCY }, worker));

    // --- Global news feed: ingest items + publisher items ---
    ingestNews = collected;
    const news = rankNews();

    // --- Derived intelligence ---
    const alerts = deriveAlerts(wfviResults, now);
    const policyPassage = predictPolicyPassage(allPolicyEvents);
    const tiers = buildTiers(wfviResults);

    // --- Source health ---
    status.news.ok = news.length > 0;
    if (status.news.ok) status.news.lastOk = now;
    status.economics.ok = econOk;
    if (econOk) status.economics.lastOk = now;
    status.policy.ok = policyOk;
    if (policyOk) status.policy.lastOk = now;

    // --- Publish ---
    if (news.length > 0) cache.news = news;
    cache.wfvi = wfviResults.sort((a, b) => b.wfvi - a.wfvi);
    cache.alerts = alerts;
    cache.policyPassage = policyPassage;
    cache.tiers = tiers;
    cache.updatedAt = now;
    console.log(
      `[ingest] published ${cache.news.length} news · WFVI for ${wfviResults.length} countries · ${alerts.length} alerts · ${Math.round((Date.now() - now) / 1000)}s`,
    );
    emit();
    schedulePersist();
    void enrichPending();
    void refreshGdelt();
  } finally {
    refreshing = false;
  }
}

// ---- Snapshot persistence -----------------------------------------------------
// The last published state is saved to the KV store (Postgres in production) so
// a restart, or the first visit after Railway wakes the app, shows the previous
// data at once — each item still carries its own publication and retrieval
// time — while fresh data is fetched in the background.
const SNAPSHOT_KEY = 'snapshot:ingest:v1';
let persistTimer: ReturnType<typeof setTimeout> | null = null;
let restoredAt: number | null = null;

function schedulePersist(): void {
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    kvSet(SNAPSHOT_KEY, {
      savedAt: Date.now(),
      cache,
      ingestNews,
      publisherNews,
      enrich: [...enrichCache.entries()],
    }).catch(() => {});
  }, 15000);
}

/** Load the last saved snapshot into memory (call once at boot, before serving). */
export async function restoreIngest(): Promise<void> {
  const snap = await kvGet<{
    savedAt: number;
    cache: IngestCache;
    ingestNews: NewsItem[];
    publisherNews: NewsItem[];
    enrich: [string, Partial<NewsItem>][];
  }>(SNAPSHOT_KEY);
  if (!snap?.value?.cache) return;
  const v = snap.value;
  Object.assign(cache, v.cache);
  ingestNews = v.ingestNews ?? [];
  publisherNews = v.publisherNews ?? [];
  for (const [id, patch] of v.enrich ?? []) enrichCache.set(id, patch);
  restoredAt = v.savedAt;
  console.log(`[ingest] restored snapshot from ${new Date(v.savedAt).toISOString()} (${cache.news.length} news, ${cache.wfvi.length} WFVI)`);
}

export function startIngestion(): void {
  // Fast start first (seconds), then the full per-country ingest.
  void refreshPublishers();
  refresh().catch((err) => console.error('[ingest] initial refresh failed', err));
  const run = () => refresh().catch((err) => console.error('[ingest] scheduled refresh failed', err));
  const runPublishers = () => void refreshPublishers();
  whileActive(run, REFRESH_MS);
  whileActive(runPublishers, PUBLISHER_REFRESH_MS);
  onWake(run);
  onWake(runPublishers);
}

/** Publisher items for the unified live feed (news terminal, briefs). */
export function publisherItems(): NewsItem[] {
  return publisherNews;
}

// ---- Getters (API surface) ---------------------------------------------
export function getNews() {
  // Relative times are recomputed on read so restored items don't show stale "x min ago".
  const items = cache.news.map((n) => (n.publishedMs ? { ...n, time: relTime(n.publishedMs) } : n));
  return { items, updatedAt: cache.updatedAt };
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
    policyPassage: cache.policyPassage,
    updatedAt: cache.updatedAt,
  };
}
export function getProfiles() {
  return { profiles: cache.profiles, updatedAt: cache.updatedAt };
}
export function getTiers() {
  return { tiers: cache.tiers, updatedAt: cache.updatedAt };
}
export function getStatus() {
  return {
    news: status.news,
    publishers: { ...status.publishers, feeds: publisherFeedStatus() },
    economics: status.economics,
    gdelt: status.gdelt,
    policy: status.policy,
    llm: { ...status.llm, ...llmInfo(), factExtraction: extractStatus() },
    scoring: { ...scorerStatus(), pipeline: pipelineStatus(), gdacs: gdacsStatus(), baseline: baselineStatus() },
    updatedAt: cache.updatedAt,
    restoredAt,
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
