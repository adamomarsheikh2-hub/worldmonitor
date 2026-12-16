// Market search: "RHM", "Rheinmetall", "gold", "EURUSD" or "XETR:RHM" → listings
// to open. Sources: the curated list (listings.ts and INSTRUMENTS below) and
// Yahoo Finance's search, the provider the quotes already come from. TradingView
// is only the chart; its symbol search is never called (docs/providers/tradingview.md).
import { EXCHANGES, exchangeByTv, exchangeOf, parseTv, US_BY_CODE, yahooCandidates, type Exchange } from './exchanges';
import { LISTINGS } from './listings';
import { inWidget, tvSymbol } from './tv';
import { quote } from './yahoo';

export interface SearchHit {
  /** What to open: a Yahoo symbol, or EXCHANGE:SYMBOL when only TradingView has it. */
  symbol: string;
  /** Short ticker for display ("RHM"). */
  ticker: string;
  name: string;
  /** Exchange name, '' for currencies, commodities and crypto. */
  exchange: string;
  exchangeIso3: string | null;
  /** Home country of the company (null when not known or not a company). */
  iso3: string | null;
  kind: 'stock' | 'etf' | 'index' | 'currency' | 'commodity' | 'crypto' | 'other';
  tv: string | null;
  /** tv = TradingView widget, own = the app's 1-year chart, none = link only. */
  chart: 'tv' | 'own' | 'none';
}

interface Entry {
  hit: SearchHit;
  /** Lower-case names and nicknames, the company name without its legal form first. */
  names: string[];
  ticker: string;
}

/** Company name without legal form, accents or punctuation: "Siemens Aktiengesellschaft" → "siemens". */
export function plainName(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/ø/g, 'o')
    .replace(/ß/g, 'ss')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9. ]+/g, ' ')
    .replace(/\b(aktiengesellschaft|ag|se|sa|s\.a\.|nv|n\.v\.|plc|p\.l\.c\.|inc\.?|corporation|corp\.?|company|co\.?|limited|ltd\.?|llc|pjsc|p\.j\.s\.c\.|kgaa|asa|ab|a s|oyj|spa|s\.p\.a\.|holdings?|group|the|societe anonyme|anonim sirketi|tbk|bhd|berhad)(?=\s|$)/g, ' ')
    .replace(/\./g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// Companies whose home country is not their exchange's country.
const HOME: Record<string, string> = {
  'AIR.DE': 'FRA', 'QIA.DE': 'NLD', 'RIO.AX': 'GBR', 'AGL.JO': 'GBR', '0005.HK': 'GBR', 'ARGX.BR': 'NLD', 'STLAM.MI': 'NLD', 'STMPA.PA': 'CHE',
  SHOP: 'CAN', SPOT: 'SWE', ARM: 'GBR', BABA: 'CHN', TSM: 'TWN', LIN: 'GBR', YPF: 'ARG', MELI: 'ARG', GGAL: 'ARG', PAM: 'ARG',
  SAP: 'DEU', NVO: 'DNK', ASML: 'NLD', TM: 'JPN', SONY: 'JPN', AZN: 'GBR', SHEL: 'GBR', BP: 'GBR',
};

// Nicknames and German names people type, per listing.
const ALIASES: Record<string, string[]> = {
  'MUV2.DE': ['munich re', 'münchener rück', 'munich re group'],
  'HNR1.DE': ['hannover re'],
  'VOW3.DE': ['vw', 'volkswagen'],
  'BMW.DE': ['bmw'],
  'MBG.DE': ['mercedes', 'daimler'],
  'DTE.DE': ['telekom', 't-mobile'],
  'LHA.DE': ['lufthansa'],
  'P911.DE': ['porsche'],
  'RO.SW': ['rog', 'roche'],
  'UBSG.SW': ['ubs'],
  'AIR.PA': ['eads'],
  'MC.PA': ['lvmh', 'louis vuitton'],
  'BA.L': ['bae'],
  'GOOGL': ['google'],
  'META': ['facebook'],
  '7203.T': ['toyota'],
  '7011.T': ['mitsubishi heavy'],
  '2222.SR': ['aramco', 'saudi aramco'],
  '005930.KS': ['samsung'],
  '012450.KS': ['hanwha'],
  '2330.TW': ['tsmc'],
  '600519.SS': ['moutai'],
  '300750.SZ': ['catl'],
  'D05.SI': ['dbs'],
  'PETR4.SA': ['petrobras'],
  'EMBJ3.SA': ['embraer'],
  'NOVO-B.CO': ['novo nordisk'],
  'PKN.WA': ['orlen'],
  'SAAB-B.ST': ['saab'],
  'LDO.MI': ['finmeccanica'],
  'DIB.AE': ['dubai islamic'],
  'EMIRATESNBD.AE': ['enbd'],
  'NBK.KW': ['national bank of kuwait'],
};

/** Abu Dhabi listings: not on Yahoo, not shown by the free widget, so link only. */
const ABU_DHABI: [string, string, string[]?][] = [
  ['ADNOCGAS', 'ADNOC Gas'],
  ['ADNOCDRILL', 'ADNOC Drilling'],
  ['ADNOCDIST', 'ADNOC Distribution'],
  ['ADNOCLS', 'ADNOC Logistics & Services'],
  ['FAB', 'First Abu Dhabi Bank'],
  ['ADCB', 'Abu Dhabi Commercial Bank'],
  ['ADIB', 'Abu Dhabi Islamic Bank'],
  ['ALDAR', 'Aldar Properties'],
  ['IHC', 'International Holding Company'],
  ['ADPORTS', 'AD Ports Group'],
  ['EAND', 'e& (Emirates Telecommunications)', ['etisalat']],
  ['FERTIGLB', 'Fertiglobe'],
  ['PRESIGHT', 'Presight AI', ['g42']],
];

const INSTRUMENTS: [string, string, SearchHit['kind'], string[]][] = [
  ['GC=F', 'Gold', 'commodity', ['gold', 'xauusd', 'xau', 'goldpreis']],
  ['SI=F', 'Silver', 'commodity', ['silver', 'silber', 'xagusd', 'xag']],
  ['BZ=F', 'Brent crude', 'commodity', ['brent', 'oil', 'crude', 'öl', 'oel', 'rohöl', 'ölpreis']],
  ['CL=F', 'WTI crude', 'commodity', ['wti', 'oil', 'crude', 'öl', 'rohöl', 'usoil']],
  ['NG=F', 'Natural gas', 'commodity', ['natural gas', 'gas', 'erdgas', 'natgas']],
  ['HG=F', 'Copper', 'commodity', ['copper', 'kupfer']],
  ['ZW=F', 'Wheat', 'commodity', ['wheat', 'weizen']],
  ['^GDAXI', 'DAX', 'index', ['dax', 'germany 40']],
  ['^GSPC', 'S&P 500', 'index', ['s&p 500', 'sp500', 's&p500', 'spx', 's and p 500']],
  ['^IXIC', 'Nasdaq', 'index', ['nasdaq', 'nasdaq composite']],
  ['^DJI', 'Dow Jones', 'index', ['dow jones', 'dow', 'djia']],
  ['^FTSE', 'FTSE 100', 'index', ['ftse', 'ftse 100']],
  ['^FCHI', 'CAC 40', 'index', ['cac', 'cac 40', 'cac40']],
  ['^STOXX50E', 'Euro Stoxx 50', 'index', ['euro stoxx 50', 'stoxx', 'eurostoxx']],
  ['^N225', 'Nikkei 225', 'index', ['nikkei', 'nikkei 225']],
  ['^HSI', 'Hang Seng', 'index', ['hang seng', 'hsi']],
  ['^TASI.SR', 'Tadawul All Share', 'index', ['tasi', 'tadawul']],
  ['^VIX', 'VIX (volatility)', 'index', ['vix']],
  ['BTC-USD', 'Bitcoin', 'crypto', ['bitcoin', 'btc', 'btcusd']],
  ['ETH-USD', 'Ethereum', 'crypto', ['ethereum', 'eth', 'ethusd']],
  ['DX-Y.NYB', 'US Dollar Index', 'index', ['dxy', 'dollar index']],
];
const INDEX_HOME: Record<string, string> = {
  '^GDAXI': 'DEU', '^GSPC': 'USA', '^IXIC': 'USA', '^DJI': 'USA', '^FTSE': 'GBR', '^FCHI': 'FRA', '^N225': 'JPN', '^HSI': 'HKG', '^TASI.SR': 'SAU',
};
const CURRENCIES = new Set(
  'USD EUR GBP JPY CHF CNY CNH INR AED SAR QAR KWD BHD OMR TRY RUB UAH PLN CZK HUF RON SEK NOK DKK ISK CAD AUD NZD MXN BRL ARS CLP COP ZAR EGP ILS SGD HKD TWD KRW THB IDR MYR PHP VND PKR BDT NGN KES MAD'.split(' '),
);

const tickerOf = (symbol: string) => symbol.replace(/^\^/, '').replace(/=[XF]$/, '').replace(/\.[A-Z]+$/i, '');
const chartOf = (symbol: string, tv: string | null): SearchHit['chart'] => (inWidget(tv) ? 'tv' : symbol.includes(':') ? 'none' : 'own');

function stockHit(symbol: string, name: string, ex: Exchange, kind: SearchHit['kind'] = 'stock', home: string | null = ex.iso3, code = ''): SearchHit {
  const tv = tvSymbol(symbol, code);
  return {
    symbol, name, ticker: tickerOf(symbol), exchange: ex.name, exchangeIso3: ex.iso3,
    iso3: kind === 'etf' ? null : home, kind, tv, chart: chartOf(symbol, tv),
  };
}

// The curated list has no exchange code for US symbols; the venue name comes
// from Yahoo's search or the quote. Until then they are simply "US".
const US_ANY: Exchange = { ...US_BY_CODE.NMS, name: 'NASDAQ / NYSE' };

const CURATED: Entry[] = [
  ...INSTRUMENTS.map(([symbol, name, kind, names]): Entry => {
    const tv = tvSymbol(symbol);
    return {
      hit: { symbol, name, ticker: tickerOf(symbol), exchange: '', exchangeIso3: null, iso3: INDEX_HOME[symbol] ?? null, kind, tv, chart: chartOf(symbol, tv) },
      names,
      ticker: tickerOf(symbol).toLowerCase(),
    };
  }),
  ...LISTINGS.trim()
    .split('\n')
    .map((row): Entry => {
      const [symbol, name] = row.split('|');
      const ex = exchangeOf(symbol) ?? US_ANY;
      const kind = /^(SPY|QQQ|GLD)$/.test(symbol) ? 'etf' : 'stock';
      return {
        hit: stockHit(symbol, name, ex, kind, HOME[symbol] ?? ex.iso3),
        names: [plainName(name), ...(ALIASES[symbol] ?? [])],
        ticker: tickerOf(symbol).toLowerCase(),
      };
    }),
  ...ABU_DHABI.map(([t, name, alias = []]): Entry => {
    const ex = EXCHANGES.find((e) => e.tv === 'ADX')!;
    const tv = `ADX:${t}`;
    return {
      hit: { symbol: tv, ticker: t, name, exchange: ex.name, exchangeIso3: ex.iso3, iso3: 'ARE', kind: 'stock', tv, chart: 'none' },
      names: [plainName(name), ...alias],
      ticker: t.toLowerCase(),
    };
  }),
];
const CURATED_BY_SYMBOL = new Map(CURATED.map((e) => [e.hit.symbol, e]));

/** Curated name for an EXCHANGE:SYMBOL that has no quote (Abu Dhabi). */
export const curatedName = (symbol: string): string | null => CURATED_BY_SYMBOL.get(symbol)?.hit.name ?? null;
/** Home country for a symbol: curated, else the country of its exchange (not for OTC and secondary venues). */
export function homeOf(symbol: string, exchangeCode = ''): string | null {
  const c = CURATED_BY_SYMBOL.get(symbol);
  if (c) return c.hit.iso3;
  const ex = exchangeOf(symbol, exchangeCode);
  return HOME[symbol] ?? (ex && !ex.secondary ? ex.iso3 : null);
}

function matchScore(e: Entry, raw: string, plain: string): number {
  if (e.ticker === raw || e.hit.symbol.toLowerCase() === raw) return 100;
  if (e.names.some((n) => n === raw || (plain && n === plain))) return 97;
  const p = plain || raw;
  if (e.names.some((n) => n.startsWith(p))) return 80;
  if (p.length >= 2 && e.names.some((n) => ` ${n}`.includes(` ${p}`))) return 70;
  if (e.ticker.startsWith(raw)) return 60;
  return 0;
}

// ---- Yahoo search --------------------------------------------------------------
interface YahooHit { symbol?: string; longname?: string; shortname?: string; exchange?: string; quoteType?: string }
const yahooCache = new Map<string, { at: number; hits: YahooHit[] }>();
const KIND: Record<string, SearchHit['kind']> = { EQUITY: 'stock', ETF: 'etf', INDEX: 'index', CURRENCY: 'currency', FUTURE: 'commodity', CRYPTOCURRENCY: 'crypto' };
let windowStart = 0;
let inWindow = 0;
const MAX_PER_MINUTE = 60;

/** Listings Yahoo knows; null when it did not answer (the curated list still works). */
async function yahooSearch(q: string): Promise<YahooHit[] | null> {
  const key = q.toLowerCase();
  const hit = yahooCache.get(key);
  if (hit && Date.now() - hit.at < 6 * 3600 * 1000) return hit.hits;
  if (Date.now() - windowStart > 60000) {
    windowStart = Date.now();
    inWindow = 0;
  }
  if (++inWindow > MAX_PER_MINUTE) return null;
  try {
    const res = await fetch(
      `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=12&newsCount=0&listsCount=0`,
      { signal: AbortSignal.timeout(4000), headers: { 'User-Agent': 'Mozilla/5.0 (worldmonitor)' } },
    );
    if (!res.ok) return null;
    const hits = ((await res.json()) as { quotes?: YahooHit[] }).quotes ?? [];
    if (yahooCache.size > 2000) yahooCache.clear();
    yahooCache.set(key, { at: Date.now(), hits });
    return hits;
  } catch {
    return null;
  }
}

function fromYahoo(y: YahooHit): (SearchHit & { secondary: boolean }) | null {
  const kind = KIND[y.quoteType ?? ''];
  const name = y.longname || y.shortname;
  if (!y.symbol || !kind || !name) return null;
  if (kind === 'stock' || kind === 'etf') {
    const ex = exchangeOf(y.symbol, y.exchange);
    if (!ex) return null; // a venue neither we nor the widget can place
    return { ...stockHit(y.symbol, name, ex, kind, ex.secondary ? null : (HOME[y.symbol] ?? ex.iso3), y.exchange), secondary: !!ex.secondary };
  }
  if (kind === 'commodity' && !tvSymbol(y.symbol)) return null; // dated futures contracts
  const tv = tvSymbol(y.symbol);
  return { symbol: y.symbol, ticker: tickerOf(y.symbol), name, exchange: '', exchangeIso3: null, iso3: INDEX_HOME[y.symbol] ?? null, kind, tv, chart: chartOf(y.symbol, tv), secondary: false };
}

// ---- search ----------------------------------------------------------------------
/** "XETR:RHM" resolved to a listing with a quote, or a chart-only entry. */
async function direct(prefix: string, ticker: string): Promise<SearchHit> {
  for (const symbol of yahooCandidates(prefix, ticker)) {
    const known = CURATED_BY_SYMBOL.get(symbol);
    // US listings: the curated row doesn't know the venue, but the visitor just named it.
    if (known) {
      const us = !symbol.includes('.') && exchangeByTv(prefix);
      return us ? { ...known.hit, exchange: us.name, tv: `${prefix}:${ticker}`, chart: 'tv' } : known.hit;
    }
    const q = await quote(symbol);
    const ex = q && exchangeOf(q.symbol, q.exchangeCode);
    if (q && ex) return stockHit(q.symbol, q.name, ex, q.type === 'ETF' ? 'etf' : 'stock', homeOf(q.symbol, q.exchangeCode), q.exchangeCode);
  }
  const tv = `${prefix}:${ticker}`;
  const curated = CURATED_BY_SYMBOL.get(tv);
  if (curated) return curated.hit;
  const ex = exchangeByTv(prefix);
  return { symbol: tv, ticker, name: tv, exchange: ex?.name ?? prefix, exchangeIso3: ex?.iso3 ?? null, iso3: null, kind: 'other', tv, chart: inWidget(tv) ? 'tv' : 'none' };
}

export async function searchMarkets(input: string, limit = 12): Promise<{ hits: SearchHit[]; partial: boolean }> {
  const q = input.trim().slice(0, 60);
  if (!q) return { hits: [], partial: false };
  const tv = parseTv(q);
  if (tv) return { hits: [await direct(tv.prefix, tv.ticker)], partial: false };

  const raw = q.toLowerCase();
  const plain = plainName(q);
  const scored = new Map<string, { hit: SearchHit; score: number }>();
  const add = (hit: SearchHit, score: number) => {
    const have = scored.get(hit.symbol);
    if (!have || score > have.score) scored.set(hit.symbol, { hit, score });
  };
  for (const e of CURATED) {
    const s = matchScore(e, raw, plain);
    if (s) add(e.hit, s);
  }
  // A currency pair ("EURUSD", "EUR/USD", "eur usd").
  const pair = q.toUpperCase().match(/^([A-Z]{3})[\s/-]?([A-Z]{3})$/);
  if (pair && pair[1] !== pair[2] && CURRENCIES.has(pair[1]) && CURRENCIES.has(pair[2])) {
    const symbol = `${pair[1]}${pair[2]}=X`;
    const t = tvSymbol(symbol);
    add({ symbol, ticker: pair[1] + pair[2], name: `${pair[1]}/${pair[2]}`, exchange: '', exchangeIso3: null, iso3: null, kind: 'currency', tv: t, chart: 'tv' }, 100);
  }

  const yahoo = await yahooSearch(q);
  (yahoo ?? []).forEach((y, i) => {
    const h = fromYahoo(y);
    if (!h) return;
    const { secondary, ...hit } = h;
    const known = CURATED_BY_SYMBOL.get(hit.symbol);
    const exact = hit.ticker.toLowerCase() === raw;
    // Curated rows keep their home country; Yahoo adds the exact US venue.
    add(
      known ? { ...known.hit, exchange: hit.exchange || known.hit.exchange, tv: hit.tv, chart: hit.chart } : hit,
      known ? Math.max(scored.get(hit.symbol)?.score ?? 0, 55) + 0.5 : (secondary ? 20 : exact ? 88 : 50) - i * 0.1,
    );
  });

  // Same score: Yahoo's order (by how much a listing is looked up) decides, so
  // 7203 is Toyota before Elm.
  const order = new Map((yahoo ?? []).map((y, i) => [y.symbol, i]));
  const pos = (h: SearchHit) => order.get(h.symbol) ?? 99;
  const ranked = [...scored.values()].sort(
    (a, b) => b.score - a.score || pos(a.hit) - pos(b.hit) || a.hit.name.length - b.hit.name.length,
  );
  // Same company on several exchanges: the first (home) listing sets the country.
  const homes = new Map<string, string>();
  for (const r of ranked) {
    const key = plainName(r.hit.name);
    const home = homes.get(key);
    if (r.hit.kind !== 'stock' || !key) continue;
    if (home && r.hit.iso3 && !CURATED_BY_SYMBOL.has(r.hit.symbol)) r.hit = { ...r.hit, iso3: home };
    else if (!home && r.hit.iso3) homes.set(key, r.hit.iso3);
  }
  return { hits: ranked.slice(0, limit).map((r) => r.hit), partial: yahoo === null };
}
