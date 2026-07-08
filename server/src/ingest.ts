// Ingestion orchestrator. Pulls real news + economics for the profiled
// countries, scores the news through the UAE lens, and holds the result in an
// in-memory cache refreshed on boot and on an interval. (No DB persistence yet;
// on restart it simply re-fetches — a few seconds during which the API returns
// whatever it has and the frontend falls back to static data.)
import { COUNTRIES } from './data/countries';
import { fetchNews } from './providers/googleNews';
import { fetchEconomics } from './providers/worldbank';
import { enrichNews, geminiEnabled } from './providers/gemini';
import { fetchArticleText } from './providers/article';
import { scoreArticle } from './lib/score';
import { buildAgreements, buildIntelligence, buildSignals } from './lib/feeds';
import type { CountryData, EconStats, NewsItem } from './types';

const PER_COUNTRY = 6;
const TOTAL_CAP = 48;
const REFRESH_MS = 30 * 60 * 1000; // 30 min
const THROTTLE_MS = 700; // politeness delay between news queries
const ENRICH_TOP = 12; // only the top items get an LLM pass
const MAX_NEW_ENRICH = 12; // cap new LLM calls per refresh (free-tier friendly)
const ENRICH_DELAY_MS = 6500; // ~9/min, under the free-tier RPM limit
const ENRICH_CACHE_CAP = 300;

// Query fragments for the per-country dossier feeds.
const SIGNAL_TERMS =
  '(acquisition OR merger OR "fund launch" OR raises OR IPO OR relocation OR "family office" OR stake OR "private equity" OR investment)';
const INTEL_TERMS =
  '(regulation OR tax OR license OR licensing OR framework OR "central bank" OR reform OR policy OR authority OR "sovereign wealth")';

// LLM enrichment cached by news id so each article is enriched at most once.
const enrichCache = new Map<string, Partial<NewsItem>>();

interface IngestCache {
  news: NewsItem[];
  economics: Record<string, EconStats>;
  countries: Record<string, CountryData>;
  updatedAt: number | null;
}

const cache: IngestCache = { news: [], economics: {}, countries: {}, updatedAt: null };

// Per-source health, updated from real fetch results each ingest cycle.
const status = {
  news: { ok: false, lastOk: null as number | null },
  economics: { ok: false, lastOk: null as number | null },
  llm: { enabled: false, ok: false, lastOk: null as number | null },
};

let refreshing = false;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function refresh(): Promise<void> {
  if (refreshing) return;
  refreshing = true;
  const collected: NewsItem[] = [];
  const economics: Record<string, EconStats> = {};
  const countryData: Record<string, CountryData> = {};

  try {
    for (const c of COUNTRIES) {
      let scoredAll: NewsItem[] = [];
      try {
        const raw = await fetchNews(c.query);
        scoredAll = raw.map((a) => scoreArticle(a, c.name)).sort((a, b) => b.score - a.score);
        collected.push(...scoredAll.slice(0, PER_COUNTRY));
      } catch (err) {
        console.error(`[ingest] news failed for ${c.name}`, err);
      }
      await sleep(THROTTLE_MS);

      // Per-country dossier feeds from real news.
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
      }

      try {
        economics[c.name] = await fetchEconomics(c.iso3);
      } catch (err) {
        console.error(`[ingest] economics failed for ${c.name}`, err);
      }

      await sleep(THROTTLE_MS);
    }

    // Dedupe by id (keep highest score), rank, cap.
    const byId = new Map<string, NewsItem>();
    for (const item of collected) {
      const existing = byId.get(item.id);
      if (!existing || item.score > existing.score) byId.set(item.id, item);
    }
    const news = [...byId.values()].sort((a, b) => b.score - a.score).slice(0, TOTAL_CAP);

    // Record source health from this cycle's real results.
    status.news.ok = news.length > 0;
    if (status.news.ok) status.news.lastOk = Date.now();
    const econOk = Object.values(economics).some((e) => Object.keys(e).length > 0);
    status.economics.ok = econOk;
    if (econOk) status.economics.lastOk = Date.now();

    // Apply any already-cached enrichment, then PUBLISH immediately so the API
    // serves real headlines fast (the LLM pass below upgrades them in place).
    for (const item of news) {
      const patch = enrichCache.get(item.id);
      if (patch) Object.assign(item, patch);
    }
    if (news.length > 0) cache.news = news;
    if (Object.keys(economics).length > 0) cache.economics = economics;
    if (Object.keys(countryData).length > 0) cache.countries = countryData;
    cache.updatedAt = Date.now();
    console.log(
      `[ingest] published ${cache.news.length} news items, dossier for ${Object.keys(cache.countries).length} countries, economics for ${Object.keys(cache.economics).length} countries`,
    );

    // Background LLM pass over the top un-enriched items (throttled under the
    // free-tier RPM; mutates the published objects in place as each completes).
    status.llm.enabled = geminiEnabled();
    if (geminiEnabled()) {
      let enriched = 0;
      let withBody = 0;
      for (const item of news.slice(0, ENRICH_TOP)) {
        if (enrichCache.has(item.id)) continue;
        if (enriched >= MAX_NEW_ENRICH) break;
        // Best-effort article body so the LLM analyses real content, not just the headline.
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
      // Already-cached enrichments also mean the LLM path is working.
      if (enrichCache.size > 0) status.llm.ok = true;
      while (enrichCache.size > ENRICH_CACHE_CAP) {
        const oldest = enrichCache.keys().next().value;
        if (oldest === undefined) break;
        enrichCache.delete(oldest);
      }
      if (enriched > 0) {
        cache.updatedAt = Date.now();
        console.log(
          `[ingest] enriched ${enriched} items (${withBody} with article body, ${enrichCache.size} cached)`,
        );
      }
    }
  } finally {
    refreshing = false;
  }
}

/** Kick off ingestion on boot and schedule periodic refreshes. */
export function startIngestion(): void {
  refresh().catch((err) => console.error('[ingest] initial refresh failed', err));
  setInterval(() => {
    refresh().catch((err) => console.error('[ingest] scheduled refresh failed', err));
  }, REFRESH_MS);
}

export function getNews(): { items: NewsItem[]; updatedAt: number | null } {
  return { items: cache.news, updatedAt: cache.updatedAt };
}

export function getEconomics(): {
  countries: Record<string, EconStats>;
  updatedAt: number | null;
} {
  return { countries: cache.economics, updatedAt: cache.updatedAt };
}

export function getCountries(): {
  countries: Record<string, CountryData>;
  updatedAt: number | null;
} {
  return { countries: cache.countries, updatedAt: cache.updatedAt };
}

export function getStatus() {
  return {
    news: status.news,
    economics: status.economics,
    llm: status.llm,
    updatedAt: cache.updatedAt,
    refreshing,
  };
}
