// Quotes from Yahoo Finance's public chart endpoint (no key). One call gives
// the latest price, day change, 52-week range and a close-price series.

export interface Quote {
  symbol: string;
  name: string;
  currency: string;
  exchange: string;
  exchangeCode: string;
  type: string;
  price: number;
  prevClose: number | null;
  change: number | null;
  changePct: number | null;
  dayHigh: number | null;
  dayLow: number | null;
  high52: number | null;
  low52: number | null;
  volume: number | null;
  time: number;
  /** True when the last trade is more than a week old (e.g. delisted / feed stopped). */
  stale: boolean;
  closes: number[];
  times: number[];
}

const cache = new Map<string, { at: number; q: Quote | null }>();

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export const SYMBOL_RE = /^[A-Za-z0-9.^=\-]{1,24}$/;

async function fetchChart(symbol: string, range: string, interval: string): Promise<Quote | null> {
  if (!SYMBOL_RE.test(symbol)) return null;
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=${interval}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(url, { signal: controller.signal, headers: { 'User-Agent': 'Mozilla/5.0 (worldmonitor)' } });
    if (!res.ok) return null;
    const j = (await res.json()) as {
      chart?: {
        result?: {
          meta: Record<string, unknown>;
          timestamp?: number[];
          indicators?: { quote?: { close?: (number | null)[] }[] };
        }[];
      };
    };
    const r = j.chart?.result?.[0];
    const m = r?.meta;
    const price = num(m?.regularMarketPrice);
    if (!r || !m || price == null || price === 0) return null;

    const rawCloses = r.indicators?.quote?.[0]?.close ?? [];
    const times: number[] = [];
    const closes: number[] = [];
    (r.timestamp ?? []).forEach((t, i) => {
      const c = rawCloses[i];
      if (typeof c === 'number' && Number.isFinite(c)) {
        times.push(t * 1000);
        closes.push(c);
      }
    });

    // Day change: prefer Yahoo's own figure, else the previous daily close.
    const prev = closes.length >= 2 && interval === '1d' ? closes[closes.length - 2] : num(m.previousClose);
    const pctYahoo = num(m.regularMarketChangePercent);
    const changePct = pctYahoo ?? (prev ? ((price - prev) / prev) * 100 : null);
    const prevClose = pctYahoo != null ? price / (1 + pctYahoo / 100) : prev;
    const time = (num(m.regularMarketTime) ?? 0) * 1000;

    return {
      symbol: String(m.symbol ?? symbol),
      name: String(m.longName ?? m.shortName ?? symbol).replace(/\s{2,}.*/, '').trim(),
      currency: String(m.currency ?? ''),
      exchange: String(m.fullExchangeName ?? m.exchangeName ?? ''),
      exchangeCode: String(m.exchangeName ?? ''),
      type: String(m.instrumentType ?? ''),
      price,
      prevClose: prevClose ?? null,
      change: prevClose != null ? price - prevClose : null,
      changePct,
      dayHigh: num(m.regularMarketDayHigh),
      dayLow: num(m.regularMarketDayLow),
      high52: num(m.fiftyTwoWeekHigh),
      low52: num(m.fiftyTwoWeekLow),
      volume: num(m.regularMarketVolume),
      time,
      stale: time > 0 && Date.now() - time > 7 * 86400 * 1000,
      closes,
      times,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Short-range quote (5 days, daily bars) — for lists and the snapshot. */
export async function quote(symbol: string): Promise<Quote | null> {
  return cached(`${symbol}|5d`, 4 * 60 * 1000, () => fetchChart(symbol, '5d', '1d'));
}

/** One-year daily history — for charts. */
export async function history(symbol: string): Promise<Quote | null> {
  return cached(`${symbol}|1y`, 60 * 60 * 1000, () => fetchChart(symbol, '1y', '1d'));
}

async function cached(key: string, ttl: number, fn: () => Promise<Quote | null>): Promise<Quote | null> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < (hit.q ? ttl : 2 * 60 * 1000)) return hit.q;
  const q = await fn();
  cache.set(key, { at: Date.now(), q });
  if (cache.size > 3000) cache.clear();
  return q;
}

/** Fetch many quotes with limited concurrency. */
export async function quotes(symbols: string[], concurrency = 6): Promise<Record<string, Quote | null>> {
  const out: Record<string, Quote | null> = {};
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(concurrency, symbols.length) }, async () => {
      while (i < symbols.length) {
        const s = symbols[i++];
        out[s] = await quote(s);
      }
    }),
  );
  return out;
}
