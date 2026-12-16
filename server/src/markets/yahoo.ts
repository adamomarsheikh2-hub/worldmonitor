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
  /** Suggested display decimals (4 for FX rates below 10), else null. */
  digits: number | null;
  closes: number[];
  times: number[];
}

const cache = new Map<string, { at: number; q: Quote | null }>();

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export const SYMBOL_RE = /^[A-Za-z0-9.^=&\-]{1,24}$/;

// Yahoo currency codes for minor units → the major currency they are quoted in.
const MINOR_UNITS: Record<string, string> = { GBp: 'GBP', GBX: 'GBP', ZAc: 'ZAR', ZAC: 'ZAR', ILA: 'ILS', KWF: 'KWD' };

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
    // Minor-unit quotes (pence, cents, agorot, fils) are converted to the major unit.
    const minor = MINOR_UNITS[String(m?.currency ?? '')];
    const div = minor === 'KWD' ? 1000 : 100; // 1,000 fils to the Kuwaiti dinar
    const major = (v: number) => (minor ? Math.round((v / div) * 1e6) / 1e6 : v);
    const sc = (v: number | null): number | null => (v == null ? null : major(v));
    const rawPrice = num(m?.regularMarketPrice);
    if (!r || !m || rawPrice == null || rawPrice === 0) return null;
    const price = major(rawPrice);

    const rawCloses = r.indicators?.quote?.[0]?.close ?? [];
    const times: number[] = [];
    const closes: number[] = [];
    (r.timestamp ?? []).forEach((t, i) => {
      const c = rawCloses[i];
      if (typeof c === 'number' && Number.isFinite(c)) {
        times.push(t * 1000);
        closes.push(major(c));
      }
    });

    // Day change: prefer Yahoo's own figure, else the previous daily close.
    // Before the open Yahoo reports 0 %, which would hide the last session's
    // move, so a 0 is only trusted when the close-to-close change is also 0.
    const prev = closes.length >= 2 && interval === '1d' ? closes[closes.length - 2] : sc(num(m.previousClose));
    const derived = prev ? ((price - prev) / prev) * 100 : null;
    const rawPct = num(m.regularMarketChangePercent);
    const pctYahoo = rawPct === 0 && derived != null && derived !== 0 ? null : rawPct;
    const changePct = pctYahoo ?? derived;
    const prevClose = pctYahoo != null ? price / (1 + pctYahoo / 100) : prev;
    const time = (num(m.regularMarketTime) ?? 0) * 1000;
    const isFx = String(m.instrumentType ?? '') === 'CURRENCY' || symbol.endsWith('=X');

    return {
      symbol: String(m.symbol ?? symbol),
      name: String(m.longName ?? m.shortName ?? symbol).replace(/\s{2,}.*/, '').trim(),
      currency: minor ?? String(m.currency ?? ''),
      exchange: String(m.fullExchangeName ?? m.exchangeName ?? ''),
      exchangeCode: String(m.exchangeName ?? ''),
      type: String(m.instrumentType ?? ''),
      price,
      prevClose: prevClose ?? null,
      change: prevClose != null ? price - prevClose : null,
      changePct,
      dayHigh: sc(num(m.regularMarketDayHigh)),
      dayLow: sc(num(m.regularMarketDayLow)),
      high52: sc(num(m.fiftyTwoWeekHigh)),
      low52: sc(num(m.fiftyTwoWeekLow)),
      volume: num(m.regularMarketVolume),
      time,
      stale: time > 0 && Date.now() - time > 7 * 86400 * 1000,
      digits: isFx && Math.abs(price) < 10 ? 4 : null,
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
  // Note: some indices (Tadawul, WIG20, SET…) come back with a single bar for
  // 1y. Yahoo has no recent history for them at any range or interval (checked
  // Dec 2026: the series stop in 2023 and only the latest bar is filled), so
  // there is nothing to fall back to here.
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
