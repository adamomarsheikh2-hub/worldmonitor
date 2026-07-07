import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import * as api from '../services/api';
import { HIGH_IMPACT } from '../data/uaeData';
import type { NewsItem } from '../types';

interface DataContextValue {
  /** Live feed when available, else the static fixtures. */
  news: NewsItem[];
  /** Real econ stat overrides: country -> { statLabel: value }. */
  economics: Record<string, Record<string, string>>;
  /** Real per-country dossier feeds (signals, intelligence, agreements). */
  countries: Record<string, api.CountryData>;
  /** True once real ingested news has loaded. */
  live: boolean;
  updatedAt: number | null;
  newsById: (id: string) => NewsItem | undefined;
  statOverride: (country: string, key: string) => string | undefined;
  countryData: (country: string) => api.CountryData | undefined;
}

const DataContext = createContext<DataContextValue | null>(null);

export function DataProvider({ children }: { children: ReactNode }) {
  // Seed with static data so the UI is populated before the fetch resolves.
  const [news, setNews] = useState<NewsItem[]>(HIGH_IMPACT);
  const [economics, setEconomics] = useState<Record<string, Record<string, string>>>({});
  const [countries, setCountries] = useState<Record<string, api.CountryData>>({});
  const [live, setLive] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    let tries = 0;
    const load = (isRetry: boolean) => {
      Promise.allSettled([api.getNews(), api.getEconomics(), api.getCountries()]).then(
        ([n, e, c]) => {
          if (!alive) return;
          let gotNews = false;
          if (n.status === 'fulfilled' && n.value.items?.length) {
            setNews(n.value.items);
            setLive(true);
            setUpdatedAt(n.value.updatedAt);
            gotNews = true;
          }
          if (e.status === 'fulfilled' && e.value.countries) {
            setEconomics(e.value.countries);
          }
          if (c.status === 'fulfilled' && c.value.countries) {
            setCountries(c.value.countries);
          }
          // Ingest may still be warming up on a fresh server; retry a few times.
          if (!gotNews && isRetry && tries < 5) {
            tries += 1;
            setTimeout(() => load(true), 6000);
          }
        },
      );
    };
    load(true);
    // Poll so LLM enrichment and newly-ingested items surface without a reload.
    const poll = setInterval(() => load(false), 90000);
    return () => {
      alive = false;
      clearInterval(poll);
    };
  }, []);

  const value = useMemo<DataContextValue>(() => {
    const byId = new Map(news.map((n) => [n.id, n]));
    return {
      news,
      economics,
      countries,
      live,
      updatedAt,
      newsById: (id) => byId.get(id),
      statOverride: (country, key) => economics[country]?.[key],
      countryData: (country) => countries[country],
    };
  }, [news, economics, countries, live, updatedAt]);

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useData(): DataContextValue {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useData must be used within DataProvider');
  return ctx;
}
