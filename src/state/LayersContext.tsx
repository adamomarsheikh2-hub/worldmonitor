// Which live layers are on (saved per browser), their data (polled only while
// on), and the item the user clicked.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { getLayer, type LayerData, type LayerKey } from '../services/layers';

const LS = 'wmLayers';
const POLL: Record<LayerKey, number> = {
  aircraft: 60_000,
  ships: 2 * 60_000,
  chokepoints: 5 * 60_000,
  cyber: 10 * 60_000,
};
const KEYS = Object.keys(POLL) as LayerKey[];

/** The clicked item, keyed by a stable id (ICAO hex, MMSI, chokepoint id, ISO3; see overlay.ts). */
export type Picked = { [K in LayerKey]: { layer: K; id: string } }[LayerKey];

interface LayersValue {
  on: Record<LayerKey, boolean>;
  toggle: (k: LayerKey) => void;
  data: Partial<LayerData>;
  picked: Picked | null;
  pick: (p: Picked | null) => void;
}

const Ctx = createContext<LayersValue | null>(null);

function readOn(): Record<LayerKey, boolean> {
  const base = { aircraft: false, ships: false, chokepoints: true, cyber: false };
  try {
    // Take only known keys with boolean values; anything else in storage (such
    // as 'flights' from before that layer was dropped) is ignored.
    const v: unknown = JSON.parse(localStorage.getItem(LS) || '{}');
    if (!v || typeof v !== 'object') return base;
    const out = { ...base };
    for (const k of KEYS) {
      const x = (v as Record<string, unknown>)[k];
      if (typeof x === 'boolean') out[k] = x;
    }
    return out;
  } catch {
    return base;
  }
}

export function LayersProvider({ children }: { children: ReactNode }) {
  const [on, setOn] = useState(readOn);
  const [data, setData] = useState<Partial<LayerData>>({});
  const [picked, pick] = useState<Picked | null>(null);

  const toggle = useCallback((k: LayerKey) => {
    setOn((cur) => {
      const next = { ...cur, [k]: !cur[k] };
      try {
        localStorage.setItem(LS, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
    setData((d) => d); // keep data; a re-enabled layer shows the last snapshot at once
    pick((p) => (p?.layer === k ? null : p));
  }, []);

  useEffect(() => {
    const timers: ReturnType<typeof setInterval>[] = [];
    let alive = true;
    for (const k of KEYS) {
      if (!on[k]) continue;
      const load = () =>
        getLayer(k)
          .then((d) => alive && setData((cur) => ({ ...cur, [k]: d })))
          .catch(() => {});
      load();
      timers.push(setInterval(load, POLL[k]));
    }
    return () => {
      alive = false;
      timers.forEach(clearInterval);
    };
  }, [on]);

  const value = useMemo(() => ({ on, toggle, data, picked, pick }), [on, toggle, data, picked]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useLayers(): LayersValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useLayers must be used within LayersProvider');
  return v;
}
