// Map a Yahoo Finance symbol (+ the exchange code Yahoo reports) to the
// TradingView "EXCHANGE:TICKER" symbol used by the embedded chart widget.
import { exchangeByTv, exchangeOf } from './exchanges';

// Where TradingView's ticker differs from Yahoo's base symbol, and the
// instruments whose widget symbol is another feed. Each was opened in the
// widget on 2026-12-16 (docs/providers/tradingview.md).
const OVERRIDES: Record<string, string> = {
  'BP.L': 'LSE:BP.',
  'BA.L': 'LSE:BA.',
  'AMXB.MX': 'BMV:AMX/B',
  'GFNORTEO.MX': 'BMV:GFNORTE/O',
  'FEMSAUBD.MX': 'BMV:FEMSA/UBD',
  'GMEXICOB.MX': 'BMV:GMEXICO/B',
  'CEMEXCPO.MX': 'BMV:CEMEX/CPO',
  '^GDAXI': 'XETR:DAX',
  // Spot / CFD feeds: the header price is Yahoo's front-month future (see `spot`).
  'GC=F': 'OANDA:XAUUSD',
  'SI=F': 'OANDA:XAGUSD',
  'BZ=F': 'OANDA:BCOUSD',
  'CL=F': 'OANDA:WTICOUSD',
  'NG=F': 'OANDA:NATGASUSD',
  'HG=F': 'OANDA:XCUUSD',
};

export function tvSymbol(yahooSymbol: string, exchangeCode = ''): string | null {
  if (OVERRIDES[yahooSymbol]) return OVERRIDES[yahooSymbol];
  const fx = yahooSymbol.match(/^([A-Z]{6})=X$/);
  if (fx) return `FX_IDC:${fx[1]}`;
  if (/^[A-Z0-9]{2,10}-USD$/.test(yahooSymbol)) return `CRYPTO:${yahooSymbol.replace('-USD', 'USD')}`;
  const ex = exchangeOf(yahooSymbol, exchangeCode);
  if (!ex) return null;
  const dot = yahooSymbol.lastIndexOf('.');
  let base = dot < 0 ? yahooSymbol.replace('-', '.') : yahooSymbol.slice(0, dot);
  if (ex.suffix === 'HK' && /^\d+$/.test(base)) base = String(Number(base)); // 0700 → 700
  // Share classes: Yahoo "NOVO-B" → TradingView "NOVO_B"; "VOW3" stays.
  if (['ST', 'CO', 'HE', 'OL'].includes(ex.suffix)) base = base.replace('-', '_');
  return `${ex.tv}:${base}`;
}

/** Feeds that are not stock exchanges but do work in the widget. */
const WIDGET_FEEDS = new Set(['OANDA', 'FX_IDC', 'FX', 'CRYPTO', 'BITSTAMP', 'TVC']);

/** Can the free widget draw this symbol? Unknown prefixes are tried: the widget says so itself. */
export function inWidget(tv: string | null): boolean {
  if (!tv) return false;
  const prefix = tv.split(':')[0];
  return WIDGET_FEEDS.has(prefix) || (exchangeByTv(prefix)?.widget ?? true);
}

/** The chart shows a spot or CFD price while the header quotes the front-month future. */
export const spotChart = (yahooSymbol: string): boolean => /=F$/.test(yahooSymbol) && !!OVERRIDES[yahooSymbol];
