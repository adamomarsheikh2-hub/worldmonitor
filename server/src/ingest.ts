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
import { cleanSource, fetchNewsStrict, isJunkHeadline } from './providers/googleNews';
import { fetchPublisherFeeds, publisherFeedStatus, type PublisherItem } from './providers/rss';
import { fetchEconomics } from './providers/worldbank';
import { fetchInstability, GdeltRefused, type GdeltSignal } from './providers/gdelt';
import { fetchPolicyEvents, type PolicyEvent } from './providers/policy';
import { enrichNews, analysisEnabled, canEnrich } from './providers/analysis';
import { llmInfo, llmRemaining } from './providers/llm';
import { fetchArticleText } from './providers/article';
import { relTime, scoreArticle } from './lib/score';
import { canonicalUrl, isAggregated, sameStory, titleTokens } from './lib/dedupe';
import { buildAgreements, buildIntelligence, buildSignals } from './lib/feeds';
import { computeWfvi, deriveAlerts, restoreWfviHistory, wfviHistorySnapshot, wfviTrend, type Alert, type WfviResult } from './lib/wfvi';
import { predictPolicyPassage, type PolicyPassage } from './lib/predict';
import type { CountryData, EconStats, NewsItem } from './types';
import { onWake, whileActive } from './activity';
import { withDeadline } from './lib/deadline';
import { BY_ISO3 } from './world/countryIndex';
import { isOffTopic } from './world/newsfilter';
import { sourceTier } from './world/newsSources';
import { placeOf } from './world/place';
import { kvGet, kvSet } from './world/persist';
import { ingestItems, pipelineStatus } from './scoring/pipeline';
import { extractStatus } from './scoring/extract';
import { scorerStatus } from './scoring/scorer';
import { gdacsStatus } from './scoring/gdacs';
import { baselineStatus } from './scoring/baseline';
import { ucdpStatus } from './scoring/ucdp';

const PER_COUNTRY = 6;
const TOTAL_CAP = 80;
const COUNTRY_CONCURRENCY = 3; // WFVI jurisdictions ingested in parallel
const ENRICH_CONCURRENCY = 3; // LLM enrichment workers
const PUBLISHER_REFRESH_MS = 10 * 60 * 1000;
const PUBLISHER_KEEP = 360;
const PUBLISHER_PER_FEED = 30; // newest of each feed, so a 100-item feed can't crowd out the rest
const PUBLISHER_SLOTS = 30; // of TOTAL_CAP, kept for publisher items so ingest scores can't crowd them out
const REFRESH_MS = 30 * 60 * 1000; // 30 min
// Headline feed age policy: items older than 72 h are dropped, unless fewer
// than MIN_FRESH stories are left, in which case the newest older items (never
// past 7 days, the Google News window) top the feed back up to MIN_FRESH.
const MAX_AGE_MS = 72 * 3600 * 1000;
const BACKFILL_MAX_AGE_MS = 7 * 24 * 3600 * 1000;
const MIN_FRESH = 30;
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
  gdelt: { ok: false, lastOk: null as number | null, error: null as string | null },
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
    const s = n.sectors[0] ?? 'General';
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

// The WFVI jurisdictions use their configured names ("United States of
// America"); publisher items must use the same name for the same country.
const CONFIG_NAME = new Map(COUNTRIES.map((c) => [c.iso3, c.name]));

function publisherToNews(p: PublisherItem): NewsItem {
  const iso = placeOf(p.title, p.summary).countries[0];
  const country = (iso && (CONFIG_NAME.get(iso) ?? BY_ISO3[iso]?.name)) || 'World';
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

// ---- Story de-duplication (lib/dedupe.ts) --------------------------------------
// The same story arrives from several outlets and syndicators ("… - Reuters",
// "… By Reuters - Investing.com"); the copy from the best source is kept.
function sourceRank(n: NewsItem): number {
  if (n.provider?.startsWith('rss:')) return 3; // official publisher feed, direct link
  if (isAggregated(n.source, n.headline)) return 0;
  if (sourceTier(n.source) <= 2) return 2;
  return 1;
}
function dedupeStories(items: NewsItem[]): NewsItem[] {
  const better = (a: NewsItem, b: NewsItem) =>
    sourceRank(a) - sourceRank(b) || a.score - b.score || (b.publishedMs ?? 0) - (a.publishedMs ?? 0);
  const kept: { item: NewsItem; tokens: Set<string>; url: string }[] = [];
  for (const item of items) {
    const tokens = titleTokens(item.headline);
    const url = canonicalUrl(item.url);
    const dup = kept.find((k) => k.item.id === item.id || (url && k.url === url) || sameStory(k.tokens, tokens));
    if (!dup) kept.push({ item, tokens, url });
    else if (better(item, dup.item) > 0) Object.assign(dup, { item, tokens, url });
  }
  return kept.map((k) => k.item).sort((a, b) => b.score - a.score);
}

/**
 * Merge ingest + publisher items, dedupe stories across both, apply the age
 * policy, rank, cap, and re-apply cached AI enrichment. Publisher items get a
 * reserved share of the feed (filled by any unused ingest slots and vice
 * versa) so the higher-scoring per-country items don't push the official
 * publisher feeds out entirely.
 */
function rankNews(): NewsItem[] {
  const now = Date.now();
  const stories = dedupeStories([...publisherNews, ...ingestNews]);
  const age = (n: NewsItem) => now - (n.publishedMs ?? now);
  let pool = stories.filter((n) => age(n) <= MAX_AGE_MS);
  if (pool.length < MIN_FRESH) {
    const older = stories
      .filter((n) => age(n) > MAX_AGE_MS && age(n) <= BACKFILL_MAX_AGE_MS)
      .sort((a, b) => age(a) - age(b))
      .slice(0, MIN_FRESH - pool.length);
    pool = [...pool, ...older].sort((a, b) => b.score - a.score);
  }
  const isPub = (n: NewsItem) => !!n.provider?.startsWith('rss:');
  const pub = pool.filter(isPub);
  const ing = pool.filter((n) => !isPub(n));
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
    // Sport, entertainment and history never reach the feed or the scores.
    const raw = (await fetchPublisherFeeds()).filter((r) => !isOffTopic(r.title, r.publisher));
    if (raw.length === 0) {
      status.publishers.ok = false;
      return;
    }
    // Every publisher item also goes into the events table for scoring.
    ingestItems(
      raw.map((r) => ({ title: r.title, url: r.url, source: r.publisher, publishedMs: r.publishedMs })),
      'publisher',
    ).catch((err) => console.error('[ingest] publisher event ingest failed', (err as Error).message));
    const perFeed = new Map<string, number>();
    publisherNews = raw
      .sort((a, b) => b.publishedMs - a.publishedMs)
      .filter((r) => {
        const n = (perFeed.get(r.provider) ?? 0) + 1;
        perFeed.set(r.provider, n);
        return n <= PUBLISHER_PER_FEED;
      })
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
        const articleText = item.url ? await withDeadline(fetchArticleText(item.url), 45_000, 'article').catch(() => null) : null;
        if (!canEnrich(item, articleText)) continue; // nothing retrieved to summarise: skip, spend nothing
        if (articleText) withBody += 1;
        const patch = await withDeadline(enrichNews(item, articleText), 3 * 60 * 1000, 'summary').catch(() => null);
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
let gdeltPausedUntil = 0;
const GDELT_REFUSALS = 3; // in a row: it is limiting this address, so stop asking …
const GDELT_PAUSE_MS = 3 * 60 * 60 * 1000; // … for this long

async function refreshGdelt(): Promise<void> {
  if (gdeltRunning || Date.now() < gdeltPausedUntil) return;
  gdeltRunning = true;
  let ok = false;
  let refused = 0;
  let error: string | null = null;
  try {
    for (const c of COUNTRIES) {
      try {
        // Throttled inside the provider; the deadline keeps one hung download from stopping the lane for good.
        const g = await withDeadline(fetchInstability(c.term), 40_000, 'GDELT');
        refused = 0;
        if (g) {
          gdeltCache.set(c.name, g);
          ok = true;
        }
      } catch (err) {
        error = (err as Error).message;
        refused = err instanceof GdeltRefused ? refused + 1 : 0;
        if (refused >= GDELT_REFUSALS) {
          gdeltPausedUntil = Date.now() + GDELT_PAUSE_MS;
          console.warn(`[ingest] gdelt refuses requests (${error}); next try in ${GDELT_PAUSE_MS / 3600000} h`);
          break;
        }
      }
    }
    status.gdelt.ok = ok;
    status.gdelt.error = ok ? null : error;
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
  /** null when the dossier searches failed (the previous dossier is kept). */
  dossier: CountryData | null;
  econ: EconStats | null;
  profile: CountryProfile;
  /** The country's news search failed (error / 429), as opposed to "no news". */
  newsFailed: boolean;
}

async function ingestCountry(c: (typeof COUNTRIES)[number], now: number): Promise<CountryResult> {
  // --- News (scored) ---
  let scoredAll: NewsItem[] = []; // items about this country (WFVI, dossier)
  let elsewhere: NewsItem[] = []; // search hits whose headline is about another country
  let newsFailed = false;
  try {
    const raw = (await fetchNewsStrict(c.query)).filter((a) => !isJunkHeadline(a.title, a.source));
    // Fresh items first (see MAX_AGE_MS), then by score, so stale items don't take the country's slots.
    const fresh = (n: NewsItem) => (Date.now() - (n.publishedMs ?? 0) <= MAX_AGE_MS ? 1 : 0);
    // A country search also returns stories about other countries ("Ho Chi Minh
    // City FDI" for Switzerland). A headline is filed under the country it
    // is about (world/place.ts: where it happens, not places it only mentions),
    // and kept out of this country's WFVI and dossier when that is another
    // country; headlines naming no place stay here.
    for (const a of raw) {
      const home = placeOf(a.title).countries[0] ?? c.iso3;
      if (home === c.iso3) scoredAll.push(scoreArticle(a, c.name));
      else elsewhere.push(scoreArticle(a, CONFIG_NAME.get(home) ?? BY_ISO3[home]?.name ?? 'World'));
    }
    scoredAll.sort((a, b) => fresh(b) - fresh(a) || b.score - a.score);
    elsewhere.sort((a, b) => fresh(b) - fresh(a) || b.score - a.score);
  } catch (err) {
    newsFailed = true;
    console.error(`[ingest] news failed for ${c.name}`, (err as Error).message);
  }

  // --- Policy / legislative events (Policy Risk sub-score) ---
  let policyEvents: PolicyEvent[] = [];
  try {
    policyEvents = await fetchPolicyEvents(c);
  } catch (err) {
    console.error(`[ingest] policy failed for ${c.name}`, err);
  }

  // --- WFVI (GDELT reading from the background lane, if it has one yet) ---
  // A failed news search reuses the last published reading: computing one from
  // no news would still advance the recorded trend and the delta baseline.
  const kept = newsFailed ? cache.wfvi.find((w) => w.country === c.name) : undefined;
  const wfvi = kept ?? computeWfvi(c, scoredAll.slice(0, 24), policyEvents, gdeltCache.get(c.name) ?? null, now);

  // --- Per-country dossier (signals / intelligence / agreements) ---
  let dossier: CountryData | null;
  try {
    const [sig, intel] = await Promise.all([fetchNewsStrict(`${c.term} ${SIGNAL_TERMS}`), fetchNewsStrict(`${c.term} ${INTEL_TERMS}`)]);
    dossier = {
      signals: buildSignals(sig.filter((a) => !isJunkHeadline(a.title, a.source))),
      intelligence: buildIntelligence(intel.filter((a) => !isJunkHeadline(a.title, a.source))),
      agreements: buildAgreements(scoredAll),
    };
  } catch (err) {
    // Keep the previous dossier (the caller does) rather than blanking it.
    console.error(`[ingest] dossier failed for ${c.name}`, (err as Error).message);
    dossier = null;
  }

  // --- Economics ---
  let econ: EconStats | null = null;
  try {
    econ = await fetchEconomics(c.iso3);
  } catch (err) {
    console.error(`[ingest] economics failed for ${c.name}`, err);
  }

  return {
    news: [...scoredAll.slice(0, PER_COUNTRY), ...elsewhere.slice(0, 4)],
    wfvi,
    policyEvents,
    dossier,
    econ,
    newsFailed,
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

// Each country's latest policy events, reused when a cycle has to skip it.
const lastPolicyEvents = new Map<string, PolicyEvent[]>();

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
        let r: CountryResult;
        try {
          r = await withDeadline(ingestCountry(c, now), 5 * 60 * 1000, c.name);
        } catch (err) {
          // Stuck or failed: keep what was published for this country and go on.
          console.error('[ingest] country skipped:', (err as Error).message);
          const prev = cache.wfvi.find((w) => w.country === c.name);
          if (prev) wfviResults.push(prev);
          collected.push(...ingestNews.filter((n) => n.country === c.name));
          allPolicyEvents.push(...(lastPolicyEvents.get(c.name) ?? []));
          continue;
        }
        // A failed news search (error / 429) keeps the country's previous news,
        // WFVI and profile instead of scoring it as if nothing happened.
        const prevWfvi = r.newsFailed ? cache.wfvi.find((w) => w.country === c.name) : undefined;
        const wfvi = prevWfvi ?? r.wfvi;
        if (prevWfvi) collected.push(...ingestNews.filter((n) => n.country === c.name));
        else collected.push(...r.news);
        wfviResults.push(wfvi);
        allPolicyEvents.push(...r.policyEvents);
        lastPolicyEvents.set(c.name, r.policyEvents);
        if (r.policyEvents.length > 0) policyOk = true;
        if (r.dossier) cache.countries[c.name] = r.dossier;
        else if (!cache.countries[c.name]) cache.countries[c.name] = { signals: buildSignals([]), intelligence: buildIntelligence([]), agreements: [] };
        if (r.econ && Object.keys(r.econ).length > 0) {
          cache.economics[c.name] = r.econ;
          econOk = true;
        }
        if (!prevWfvi || !cache.profiles[c.name]) cache.profiles[c.name] = r.profile;
        cache.wfvi = [...cache.wfvi.filter((w) => w.country !== c.name), wfvi].sort((a, b) => b.wfvi - a.wfvi);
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
      wfviHistory: wfviHistorySnapshot(),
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
    wfviHistory?: Parameters<typeof restoreWfviHistory>[0];
  }>(SNAPSHOT_KEY);
  if (!snap?.value?.cache) return;
  const v = snap.value;
  Object.assign(cache, v.cache);
  // WFVI trends come only from recorded readings. Older snapshots carry a
  // generated 12-point history; it is replaced by what was recorded (or none).
  restoreWfviHistory(v.wfviHistory);
  cache.wfvi = (cache.wfvi ?? []).map((w) => ({ ...w, trend: wfviTrend(w.country) }));
  // Re-run today's tagger over saved items (older snapshots carry templated
  // prose, default sectors and messy source names), then re-rank.
  const rescore = (n: NewsItem): NewsItem => {
    const item = scoreArticle(
      { title: n.headline, source: cleanSource(n.source), url: n.url ?? '', publishedMs: n.publishedMs ?? Date.now(), retrievedMs: n.retrievedMs, provider: n.provider, summary: n.feedSummary },
      n.country,
    );
    if (n.feedSummary) item.summary = n.feedSummary;
    return item;
  };
  ingestNews = (v.ingestNews ?? []).filter((n) => !isJunkHeadline(n.headline, n.source)).map(rescore);
  publisherNews = (v.publisherNews ?? []).filter((n) => n.url && !isOffTopic(n.headline, n.source)).map((n) =>
    publisherToNews({
      title: n.headline,
      summary: n.feedSummary ?? '',
      url: n.url!,
      publisher: n.source,
      provider: n.provider ?? 'rss',
      publishedMs: n.publishedMs ?? Date.now(),
      retrievedMs: n.retrievedMs ?? Date.now(),
    }),
  );
  for (const [id, patch] of v.enrich ?? []) enrichCache.set(id, patch);
  if (ingestNews.length || publisherNews.length) cache.news = rankNews();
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
    scoring: { ...scorerStatus(), pipeline: pipelineStatus(), gdacs: gdacsStatus(), baseline: baselineStatus(), ucdp: ucdpStatus() },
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
