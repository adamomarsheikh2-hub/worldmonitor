// Live market snapshot (indices, FX, commodities, crypto, each country's index),
// polled every 2 minutes.
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { getMarkets, type MarketsSnapshot } from '../services/markets';

const EMPTY: MarketsSnapshot = { groups: [], countries: {}, updatedAt: null };
const MarketsContext = createContext<MarketsSnapshot>(EMPTY);

export function MarketsProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<MarketsSnapshot>(EMPTY);
  useEffect(() => {
    let alive = true;
    const load = () =>
      getMarkets()
        .then((d) => alive && setData(d))
        .catch(() => {});
    load();
    const t = setInterval(load, 120000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);
  return <MarketsContext.Provider value={data}>{children}</MarketsContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useMarkets(): MarketsSnapshot {
  return useContext(MarketsContext);
}
