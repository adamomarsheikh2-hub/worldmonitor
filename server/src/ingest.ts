// Ingestion orchestrator. Pulls real news + economics for the profiled
// countries, scores the news through the UAE lens, and holds the result in an
// in-memory cache refreshed on boot and on an interval. (No DB persistence yet;
// on restart it simply re-fetches — a few seconds during which the API returns
// whatever it has and the frontend falls back to static data.)
import { COUNTRIES } from './data/countries';
import { fetchNews } from './providers/googleNews';
import { fetchEconomics } from './providers/worldbank';
import { scoreArticle } from './lib/score';
import type { EconStats, NewsItem } from './types';

const PER_COUNTRY = 6;
const TOTAL_CAP = 48;
const REFRESH_MS = 30 * 60 * 1000; // 30 min
const THROTTLE_MS = 700; // politeness delay between news queries

interface IngestCache {
  news: NewsItem[];
  economics: Record<string, EconStats>;
  updatedAt: number | null;
}

const cache: IngestCache = { news: [], economics: {}, updatedAt: null };
let refreshing = false;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function refresh(): Promise<void> {
  if (refreshing) return;
  refreshing = true;
  const collected: NewsItem[] = [];
  const economics: Record<string, EconStats> = {};

  try {
    for (const c of COUNTRIES) {
      try {
        const raw = await fetchNews(c.query);
        const scored = raw
          .map((a) => scoreArticle(a, c.name))
          .sort((a, b) => b.score - a.score)
          .slice(0, PER_COUNTRY);
        collected.push(...scored);
      } catch (err) {
        console.error(`[ingest] news failed for ${c.name}`, err);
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

    if (news.length > 0) cache.news = news;
    if (Object.keys(economics).length > 0) cache.economics = economics;
    cache.updatedAt = Date.now();
    console.log(
      `[ingest] refreshed: ${cache.news.length} news items, economics for ${Object.keys(cache.economics).length} countries`,
    );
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
