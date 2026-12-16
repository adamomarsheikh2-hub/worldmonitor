// Client for the Markets API.
import { appLocale } from '../i18n';

export interface Brief {
  symbol: string;
  name: string;
  price: number;
  change: number | null;
  changePct: number | null;
  currency: string;
  stale: boolean;
  time: number;
  spark: number[];
  /** Decimals to show (4 for FX rates below 10); absent = by magnitude. */
  digits?: number | null;
}

export interface MarketsSnapshot {
  groups: { key: string; label: string; items: Brief[] }[];
  countries: Record<string, Brief>;
  updatedAt: number | null;
}

export interface CountryMarkets {
  index: (Brief & { high52: number | null; low52: number | null; closes: number[]; times: number[] }) | null;
  companies: (Brief & { tv: string | null })[];
}

export interface StockDetail {
  symbol: string;
  name: string;
  currency: string;
  exchange: string;
  type: string;
  /** Null for a listing only TradingView has (no quote). */
  price: number | null;
  change: number | null;
  changePct: number | null;
  dayHigh: number | null;
  dayLow: number | null;
  high52: number | null;
  low52: number | null;
  volume: number | null;
  time: number;
  /** Decimals to show (4 for FX rates below 10); absent = by magnitude. */
  digits?: number | null;
  stale: boolean;
  tv: string | null;
  /** The free TradingView widget can draw `tv`; otherwise the app draws its own chart. */
  widget: boolean;
  /** The chart is a spot price while the header quotes the front-month future. */
  spot: boolean;
  /** Home country, when known. */
  iso3: string | null;
  closes: number[];
  times: number[];
}

export interface StockNews {
  title: string;
  source: string;
  url: string;
  publishedMs: number;
}

/** One listing found by the market search. */
export interface SearchHit {
  symbol: string;
  ticker: string;
  name: string;
  exchange: string;
  exchangeIso3: string | null;
  iso3: string | null;
  kind: 'stock' | 'etf' | 'index' | 'currency' | 'commodity' | 'crypto' | 'other';
  tv: string | null;
  chart: 'tv' | 'own' | 'none';
}

export interface StockNote {
  summary: string;
  drivers: string[];
  risks: string[];
  generatedAt: number;
}

async function get<T>(url: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`${url} ${res.status}`);
  return res.json();
}

export const getMarkets = () => get<MarketsSnapshot>('/api/markets');
export const getCountryMarkets = (iso3: string) => get<CountryMarkets>(`/api/markets/country/${encodeURIComponent(iso3)}`);
export const getStock = (symbol: string) => get<StockDetail>(`/api/stock/${encodeURIComponent(symbol)}`);
/** Null items = the news search didn't answer (as opposed to an empty list). */
export const getStockNews = (symbol: string) => get<{ items: StockNews[] | null }>(`/api/stock/${encodeURIComponent(symbol)}/news`);
export const searchMarkets = (q: string, signal?: AbortSignal) =>
  get<{ hits: SearchHit[]; partial: boolean }>(`/api/markets/search?q=${encodeURIComponent(q)}`, signal);
export const getStockNote = (symbol: string, lang: string) =>
  get<{ note: StockNote | null; ai: boolean }>(`/api/stock/${encodeURIComponent(symbol)}/ai?lang=${lang}`);

// ---- presentation helpers ------------------------------------------------------
/** `fixed`: decimals the server asks for (4 for FX rates below 10). `locale`: defaults to the app language. */
export function fmtPrice(v: number | null | undefined, currency = '', fixed?: number, locale = appLocale()): string {
  if (v == null) return '—';
  const abs = Math.abs(v);
  const digits = fixed ?? (abs >= 1000 ? 0 : abs >= 100 ? 1 : abs >= 1 ? 2 : 4);
  const s = v.toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return currency && currency !== 'USD' ? `${s} ${currency}` : currency === 'USD' ? `$${s}` : s;
}

export function fmtPct(v: number | null | undefined, locale = appLocale()): string {
  if (v == null) return '—';
  const s = v.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  // German sets the percent sign apart; a narrow no-break space keeps it attached.
  return `${v > 0 ? '+' : ''}${s}${locale.startsWith('de') ? ' %' : '%'}`;
}

export const upDown = (v: number | null | undefined) => (v == null ? '' : v > 0.0001 ? 'up' : v < -0.0001 ? 'down' : '');

/** Diverging colour for a day change, used to tint the globe in Markets mode. */
export function changeColor(pct: number | null | undefined): string {
  if (pct == null) return '#3a4660';
  if (pct >= 2) return '#2f9e62';
  if (pct >= 1) return '#46b377';
  if (pct >= 0.25) return '#86c79c';
  if (pct > -0.25) return '#8f98a8';
  if (pct > -1) return '#e09a8c';
  if (pct > -2) return '#d26a5a';
  return '#b8473a';
}
