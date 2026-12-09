// Live world state: country index, per-country threat map and World Tension.
// Polled every minute — the server sweep fills countries in progressively.
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import * as world from '../services/world';

interface WorldContextValue {
  index: world.IndexEntry[];
  byIso3: Record<string, world.IndexEntry>;
  atlas: Record<string, string>;
  threat: world.WorldResponse['threat'];
  tension: world.WorldTension | null;
  /** Resolve a country name (any of our datasets' spellings) to ISO3. */
  isoForName: (name: string) => string | undefined;
}

const WorldContext = createContext<WorldContextValue | null>(null);

// Names used by the atlas / legacy data that differ from the index's common names.
const NAME_ALIASES: Record<string, string> = {
  'united states of america': 'USA',
  'united states': 'USA',
  'dem. rep. congo': 'COD',
  'central african rep.': 'CAF',
  's. sudan': 'SSD',
  'bosnia and herz.': 'BIH',
  'dominican rep.': 'DOM',
  'eq. guinea': 'GNQ',
  'w. sahara': 'ESH',
  'solomon is.': 'SLB',
  'falkland is.': 'FLK',
  'fr. s. antarctic lands': 'ATF',
  "côte d'ivoire": 'CIV',
  eswatini: 'SWZ',
  macedonia: 'MKD',
  palestine: 'PSE',
  kosovo: 'UNK',
};

export function WorldProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<world.WorldResponse | null>(null);

  useEffect(() => {
    let alive = true;
    const load = () =>
      world
        .getWorld()
        .then((d) => alive && setData(d))
        .catch(() => {});
    load();
    const t = setInterval(load, 60000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);

  const value = useMemo<WorldContextValue>(() => {
    const index = data?.index ?? [];
    const byIso3 = Object.fromEntries(index.map((c) => [c.iso3, c]));
    const byName = new Map<string, string>();
    for (const c of index) {
      byName.set(c.name.toLowerCase(), c.iso3);
      byName.set(c.nameDe.toLowerCase(), c.iso3);
    }
    return {
      index,
      byIso3,
      atlas: data?.atlas ?? {},
      threat: data?.threat ?? {},
      tension: data?.tension ?? null,
      isoForName: (name: string) => {
        const k = name.toLowerCase();
        return NAME_ALIASES[k] ?? byName.get(k);
      },
    };
  }, [data]);

  return <WorldContext.Provider value={value}>{children}</WorldContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useWorld(): WorldContextValue {
  const ctx = useContext(WorldContext);
  if (!ctx) throw new Error('useWorld must be used within WorldProvider');
  return ctx;
}
