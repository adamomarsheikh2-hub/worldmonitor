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
  // ---- Abu Dhabi Global Intelligence Platform ----
  wfvi: api.WfviResult[];
  alerts: api.Alert[];
  predictions: api.PredictionsResponse | null;
  targets: api.TargetEntity[];
  profiles: Record<string, api.CountryProfile>;
  tiers: api.TierGroup[];
  flows: api.FlowLink[];
  /** country -> traffic-light tier derived from WFVI (for globe tinting). */
  wfviTier: Record<string, 'red' | 'yellow' | 'green'>;
  /** True once real ingested news has loaded. */
  live: boolean;
  updatedAt: number | null;
  newsById: (id: string) => NewsItem | undefined;
  statOverride: (country: string, key: string) => string | undefined;
  countryData: (country: string) => api.CountryData | undefined;
  wfviFor: (country: string) => api.WfviResult | undefined;
  profileFor: (country: string) => api.CountryProfile | undefined;
}

const DataContext = createContext<DataContextValue | null>(null);

function toTier(wfvi: number): 'red' | 'yellow' | 'green' {
  if (wfvi >= 70) return 'red';
  if (wfvi >= 40) return 'yellow';
  return 'green';
}

export function DataProvider({ children }: { children: ReactNode }) {
  // Seed with static data so the UI is populated before the fetch resolves.
  const [news, setNews] = useState<NewsItem[]>(HIGH_IMPACT);
  const [economics, setEconomics] = useState<Record<string, Record<string, string>>>({});
  const [countries, setCountries] = useState<Record<string, api.CountryData>>({});
  const [wfvi, setWfvi] = useState<api.WfviResult[]>([]);
  const [alerts, setAlerts] = useState<api.Alert[]>([]);
  const [predictions, setPredictions] = useState<api.PredictionsResponse | null>(null);
  const [targets, setTargets] = useState<api.TargetEntity[]>([]);
  const [profiles, setProfiles] = useState<Record<string, api.CountryProfile>>({});
  const [tiers, setTiers] = useState<api.TierGroup[]>([]);
  const [flows, setFlows] = useState<api.FlowLink[]>([]);
  const [live, setLive] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    let tries = 0;
    const load = (isRetry: boolean) => {
      Promise.allSettled([
        api.getNews(),
        api.getEconomics(),
        api.getCountries(),
        api.getWfvi(),
        api.getAlerts(),
        api.getPredictions(),
        api.getTargets(),
        api.getProfiles(),
        api.getTiers(),
        api.getFlows(),
      ]).then((r) => {
        if (!alive) return;
        const [n, e, c, w, al, pr, tg, pf, ti, fl] = r;
        let gotNews = false;
        if (n.status === 'fulfilled' && n.value.items?.length) {
          setNews(n.value.items);
          setLive(true);
          setUpdatedAt(n.value.updatedAt);
          gotNews = true;
        }
        if (e.status === 'fulfilled' && e.value.countries) setEconomics(e.value.countries);
        if (c.status === 'fulfilled' && c.value.countries) setCountries(c.value.countries);
        if (w.status === 'fulfilled' && w.value.countries?.length) setWfvi(w.value.countries);
        if (al.status === 'fulfilled') setAlerts(al.value.alerts ?? []);
        if (pr.status === 'fulfilled') setPredictions(pr.value);
        if (tg.status === 'fulfilled') setTargets(tg.value.targets ?? []);
        if (pf.status === 'fulfilled' && pf.value.profiles) setProfiles(pf.value.profiles);
        if (ti.status === 'fulfilled') setTiers(ti.value.tiers ?? []);
        if (fl.status === 'fulfilled') setFlows(fl.value.links ?? []);
        // Ingest may still be warming up on a fresh server; retry a few times.
        if (!gotNews && isRetry && tries < 6) {
          tries += 1;
          setTimeout(() => load(true), 6000);
        }
      });
    };
    load(true);
    // Poll so LLM enrichment and newly-ingested items surface without a reload.
    const poll = setInterval(() => load(false), 90000);

    // Live push: the server streams fresh WFVI + alerts on each refresh (SSE).
    let es: EventSource | null = null;
    try {
      es = new EventSource(`${'/api'}/stream`);
      es.addEventListener('snapshot', (ev) => {
        if (!alive) return;
        try {
          const snap = JSON.parse((ev as MessageEvent).data) as {
            wfvi: api.WfviResult[];
            alerts: api.Alert[];
            updatedAt: number | null;
          };
          if (snap.wfvi?.length) setWfvi(snap.wfvi);
          if (snap.alerts) setAlerts(snap.alerts);
          if (snap.updatedAt) setUpdatedAt(snap.updatedAt);
        } catch {
          /* ignore malformed frame */
        }
      });
    } catch {
      /* SSE unsupported — polling still keeps data fresh */
    }

    return () => {
      alive = false;
      clearInterval(poll);
      es?.close();
    };
  }, []);

  const value = useMemo<DataContextValue>(() => {
    const byId = new Map(news.map((n) => [n.id, n]));
    const wfviByCountry = new Map(wfvi.map((w) => [w.country, w]));
    const wfviTier: Record<string, 'red' | 'yellow' | 'green'> = {};
    for (const w of wfvi) wfviTier[w.country] = toTier(w.wfvi);
    return {
      news,
      economics,
      countries,
      wfvi,
      alerts,
      predictions,
      targets,
      profiles,
      tiers,
      flows,
      wfviTier,
      live,
      updatedAt,
      newsById: (id) => byId.get(id),
      statOverride: (country, key) => economics[country]?.[key],
      countryData: (country) => countries[country],
      wfviFor: (country) => wfviByCountry.get(country),
      profileFor: (country) => profiles[country],
    };
  }, [news, economics, countries, wfvi, alerts, predictions, targets, profiles, tiers, flows, live, updatedAt]);

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useData(): DataContextValue {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useData must be used within DataProvider');
  return ctx;
}
