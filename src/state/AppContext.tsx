import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { COUNTRIES } from '../data/countries';
import { isMonitored } from '../data/monitored';
import { LS_PRIO, LS_SAVED, LS_THEME, type SectionKey } from '../lib/constants';
import type { OppCategory, ThemeName } from '../types';
import * as api from '../services/api';
import { useWorld } from './WorldContext';
import { announceSelection } from '../lib/sync';

type View = 'globe' | 'country';
type MarkMap = Record<string, boolean>;

export interface AppState {
  theme: ThemeName;
  view: View;
  selected: string | null;
  section: SectionKey;
  oppCat: OppCategory;
  query: string;
  region: string;
  filters: Record<string, boolean>;
  newsId: string | null;
  saved: MarkMap;
  prio: MarkMap;
  listOpen: boolean;
  intelOpen: boolean;
  toast: string | null;
  /** ISO3 of the country open in the side panel. */
  panelIso3: string | null;
  /** First place: world situation. Second place: markets / trading. */
  mode: 'world' | 'markets';
  /** Yahoo symbol of the stock open in the detail view. */
  stock: string | null;
}

export interface AppActions {
  toggleTheme: () => void;
  selectCountry: (name: string) => void;
  goGlobe: () => void;
  setSection: (key: SectionKey) => void;
  setOppCat: (name: OppCategory) => void;
  setQuery: (q: string) => void;
  setRegion: (r: string) => void;
  toggleFilter: (key: string) => void;
  clearFilters: () => void;
  openNews: (id: string) => void;
  closeNews: () => void;
  toggleSave: () => void;
  togglePrio: () => void;
  openList: () => void;
  closeList: () => void;
  openIntel: () => void;
  closeIntel: () => void;
  openFromList: (id: string) => void;
  openCountryFromNews: (name: string) => void;
  openPanel: (iso3: string) => void;
  closePanel: () => void;
  /** Open the legacy deals & investment dossier for a country name. */
  openDossier: (name: string) => void;
  hasDossier: (name: string) => boolean;
  setMode: (m: 'world' | 'markets') => void;
  openStock: (symbol: string) => void;
  closeStock: () => void;
}

export type AppContextValue = AppState & AppActions;

const AppContext = createContext<AppContextValue | null>(null);

// Stored values can be anything (a hand edit, an old build, "null"): keep only
// a plain object of `true` flags, since `saved[id]` on null crashes rendering.
function readJSON(key: string): MarkMap {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(key) || '{}');
    if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
    return Object.fromEntries(Object.entries(v).filter(([, x]) => x === true));
  } catch {
    return {};
  }
}

function readTheme(): ThemeName {
  // Dark (navy) is the default on first load; an explicit choice is still persisted.
  try {
    return localStorage.getItem(LS_THEME) === 'warm' ? 'warm' : 'navy';
  } catch {
    return 'navy';
  }
}

function persist(key: string, value: MarkMap) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore */
  }
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<ThemeName>(readTheme);
  const [view, setView] = useState<View>('globe');
  const [selected, setSelected] = useState<string | null>(null);
  const [section, setSectionState] = useState<SectionKey>('opportunities');
  const [oppCat, setOppCatState] = useState<OppCategory>('Companies');
  const [query, setQueryState] = useState('');
  const [region, setRegionState] = useState('All Regions');
  const [filters, setFilters] = useState<Record<string, boolean>>({});
  const [newsId, setNewsId] = useState<string | null>(null);
  const [saved, setSaved] = useState<MarkMap>(() => readJSON(LS_SAVED));
  const [prio, setPrio] = useState<MarkMap>(() => readJSON(LS_PRIO));
  const [listOpen, setListOpen] = useState(false);
  const [intelOpen, setIntelOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [panelIso3, setPanelIso3] = useState<string | null>(null);
  const [mode, setModeState] = useState<'world' | 'markets'>(() => {
    try {
      return localStorage.getItem('wmMode') === 'markets' ? 'markets' : 'world';
    } catch {
      return 'world';
    }
  });
  const [stock, setStock] = useState<string | null>(null);
  const setMode = useCallback((m: 'world' | 'markets') => {
    setModeState(m);
    try {
      localStorage.setItem('wmMode', m);
    } catch {
      /* ignore */
    }
  }, []);
  const openStock = useCallback((symbol: string) => setStock(symbol), []);
  const closeStock = useCallback(() => setStock(null), []);
  const { isoForName } = useWorld();
  const isoRef = useRef(isoForName);
  isoRef.current = isoForName;
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Current values, readable from stable toggle callbacks.
  const newsIdRef = useRef<string | null>(newsId);
  newsIdRef.current = newsId;
  const savedRef = useRef(saved);
  savedRef.current = saved;
  const prioRef = useRef(prio);
  prioRef.current = prio;

  // Persist theme.
  useEffect(() => {
    try {
      localStorage.setItem(LS_THEME, theme);
    } catch {
      /* ignore */
    }
  }, [theme]);

  // Hydrate My List from the backend; falls back to the localStorage seed if offline.
  useEffect(() => {
    let alive = true;
    api
      .getList()
      .then((res) => {
        if (!alive) return;
        setSaved(res.saved);
        setPrio(res.prio);
        persist(LS_SAVED, res.saved);
        persist(LS_PRIO, res.prio);
      })
      .catch(() => {
        /* offline / no backend — keep the localStorage-seeded state */
      });
    return () => {
      alive = false;
    };
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((t) => (t === 'navy' ? 'warm' : 'navy'));
  }, []);

  const openCountry = useCallback((name: string) => {
    setView('country');
    setSelected(name);
    // Static countries lead with Opportunities; monitored-only ones lead with
    // Live Market Signals (no static opportunities fixture).
    setSectionState(COUNTRIES[name] ? 'opportunities' : 'signals');
    setOppCatState('Companies');
  }, []);

  const selectCountry = useCallback(
    (name: string) => {
      // Every country opens the side panel; unknown names flash a toast.
      const iso = isoRef.current(name);
      if (iso) {
        setToast(null);
        setPanelIso3(iso);
      } else {
        setToast(name);
        if (toastTimer.current) clearTimeout(toastTimer.current);
        toastTimer.current = setTimeout(() => setToast(null), 2600);
      }
    },
    [openCountry],
  );

  const goGlobe = useCallback(() => {
    setView('globe');
    setSelected(null);
  }, []);

  const setSection = useCallback((key: SectionKey) => setSectionState(key), []);
  const setOppCat = useCallback((name: OppCategory) => setOppCatState(name), []);
  const setQuery = useCallback((q: string) => setQueryState(q), []);
  const setRegion = useCallback((r: string) => setRegionState(r), []);

  const toggleFilter = useCallback((key: string) => {
    setFilters((f) => {
      const next = { ...f, [key]: !f[key] };
      if (!next[key]) delete next[key];
      return next;
    });
  }, []);

  const clearFilters = useCallback(() => {
    setFilters({});
    setQueryState('');
    setRegionState('All Regions');
  }, []);

  const openNews = useCallback((id: string) => setNewsId(id), []);
  const closeNews = useCallback(() => setNewsId(null), []);

  const toggleSave = useCallback(() => {
    const id = newsIdRef.current;
    if (!id) return;
    const nextVal = !savedRef.current[id];
    setSaved((s) => {
      const next = { ...s };
      if (nextVal) next[id] = true;
      else delete next[id];
      persist(LS_SAVED, next);
      return next;
    });
    // Persist to the backend; localStorage retains the optimistic state if offline.
    api.setMark(id, { saved: nextVal }).catch(() => {});
  }, []);

  const togglePrio = useCallback(() => {
    const id = newsIdRef.current;
    if (!id) return;
    const nextVal = !prioRef.current[id];
    setPrio((p) => {
      const next = { ...p };
      if (nextVal) next[id] = true;
      else delete next[id];
      persist(LS_PRIO, next);
      return next;
    });
    api.setMark(id, { prio: nextVal }).catch(() => {});
  }, []);

  const openList = useCallback(() => setListOpen(true), []);
  const closeList = useCallback(() => setListOpen(false), []);
  const openIntel = useCallback(() => setIntelOpen(true), []);
  const closeIntel = useCallback(() => setIntelOpen(false), []);

  const openFromList = useCallback((id: string) => {
    setListOpen(false);
    setNewsId(id);
  }, []);

  const openCountryFromNews = useCallback(
    (name: string) => {
      const iso = isoRef.current(name);
      if (!iso) return;
      setNewsId(null);
      setPanelIso3(iso);
    },
    [],
  );

  // Let a news terminal in another tab follow the globe.
  useEffect(() => {
    if (panelIso3) announceSelection(panelIso3);
  }, [panelIso3]);

  const openPanel = useCallback((iso3: string) => setPanelIso3(iso3), []);
  const closePanel = useCallback(() => setPanelIso3(null), []);
  const hasDossier = useCallback((name: string) => !!COUNTRIES[name] || isMonitored(name), []);
  const openDossier = useCallback(
    (name: string) => {
      if (COUNTRIES[name] || isMonitored(name)) openCountry(name);
    },
    [openCountry],
  );

  useEffect(() => {
    return () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, []);

  const value = useMemo<AppContextValue>(
    () => ({
      theme,
      view,
      selected,
      section,
      oppCat,
      query,
      region,
      filters,
      newsId,
      saved,
      prio,
      listOpen,
      intelOpen,
      toast,
      panelIso3,
      openPanel,
      closePanel,
      openDossier,
      hasDossier,
      mode,
      stock,
      setMode,
      openStock,
      closeStock,
      toggleTheme,
      selectCountry,
      goGlobe,
      setSection,
      setOppCat,
      setQuery,
      setRegion,
      toggleFilter,
      clearFilters,
      openNews,
      closeNews,
      toggleSave,
      togglePrio,
      openList,
      closeList,
      openIntel,
      closeIntel,
      openFromList,
      openCountryFromNews,
    }),
    [
      theme,
      view,
      selected,
      section,
      oppCat,
      query,
      region,
      filters,
      newsId,
      saved,
      prio,
      listOpen,
      intelOpen,
      toast,
      panelIso3,
      openPanel,
      closePanel,
      openDossier,
      hasDossier,
      mode,
      stock,
      setMode,
      openStock,
      closeStock,
      toggleTheme,
      selectCountry,
      goGlobe,
      setSection,
      setOppCat,
      setQuery,
      setRegion,
      toggleFilter,
      clearFilters,
      openNews,
      closeNews,
      toggleSave,
      togglePrio,
      openList,
      closeList,
      openIntel,
      closeIntel,
      openFromList,
      openCountryFromNews,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}
