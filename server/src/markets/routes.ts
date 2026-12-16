// Markets API.
//   GET /api/markets                  → global snapshot + each country's index day change
//   GET /api/markets/country/:iso3    → benchmark index (1y) + largest listed companies
//   GET /api/markets/search?q=        → listings for a ticker, company name or EXCHANGE:SYMBOL
//   GET /api/stock/:symbol            → quote, 1y history, TradingView symbol
//   GET /api/stock/:symbol/news       → company news (slower, so separate)
//   GET /api/stock/:symbol/ai?lang=   → AI note on what is moving the stock (cached 3h)
import express, { type Request, type Response } from 'express';
import { COMPANIES, COUNTRY_INDEX, SNAPSHOT } from './registry';
import { SYMBOL_RE, history, quote, quotes, type Quote } from './yahoo';
import { inWidget, spotChart, tvSymbol } from './tv';
import { exchangeByTv, parseTv, yahooCandidates } from './exchanges';
import { curatedName, homeOf, searchMarkets } from './search';
import { fetchNews } from '../providers/googleNews';
import { chat, llmEnabled, parseJsonObject } from '../providers/llm';
import { kvGet, kvSet } from '../world/persist';
import { onWake, whileActive } from '../activity';

export const marketsRouter = express.Router();

const brief = (q: Quote | null | undefined, name?: string) =>
  q
    ? {
        symbol: q.symbol,
        name: name ?? q.name,
        price: q.price,
        change: q.change,
        changePct: q.changePct,
        currency: q.currency,
        stale: q.stale,
        digits: q.digits,
        time: q.time,
        spark: q.closes.slice(-5),
      }
    : null;

// ---- snapshot, refreshed in the background ------------------------------------
let snapshot: { groups: unknown[]; countries: Record<string, unknown>; updatedAt: number | null } = {
  groups: [],
  countries: {},
  updatedAt: null,
};

async function refreshSnapshot(): Promise<void> {
  const symbols = [
    ...new Set([...SNAPSHOT.flatMap((g) => g.items.map((i) => i.symbol)), ...Object.values(COUNTRY_INDEX).map((i) => i.symbol)]),
  ];
  const q = await quotes(symbols, 6);
  const groups = SNAPSHOT.map((g) => ({
    key: g.key,
    label: g.label,
    items: g.items.map((i) => brief(q[i.symbol], i.name)).filter(Boolean),
  }));
  const countries: Record<string, unknown> = {};
  for (const [iso3, inst] of Object.entries(COUNTRY_INDEX)) {
    const b = brief(q[inst.symbol], inst.name);
    if (b) countries[iso3] = b;
  }
  if (groups.some((g) => g.items.length)) snapshot = { groups, countries, updatedAt: Date.now() };
}

export function startMarkets(): void {
  refreshSnapshot().catch((err) => console.error('[markets] snapshot failed', err));
  const run = () => refreshSnapshot().catch((err) => console.error('[markets] snapshot failed', err));
  whileActive(run, 5 * 60 * 1000);
  onWake(run);
}

marketsRouter.get('/markets', (_req: Request, res: Response) => {
  res.json(snapshot);
});

marketsRouter.get('/markets/search', async (req: Request, res: Response) => {
  res.json(await searchMarkets(typeof req.query.q === 'string' ? req.query.q : ''));
});

marketsRouter.get('/markets/country/:iso3', async (req: Request, res: Response) => {
  const iso3 = String(req.params.iso3).toUpperCase();
  const idx = COUNTRY_INDEX[iso3];
  const list = COMPANIES[iso3] ?? [];
  const [indexHist, q] = await Promise.all([idx ? history(idx.symbol) : Promise.resolve(null), quotes(list, 6)]);
  res.json({
    index: indexHist
      ? {
          ...brief(indexHist, idx!.name),
          high52: indexHist.high52,
          low52: indexHist.low52,
          closes: indexHist.closes,
          times: indexHist.times,
        }
      : null,
    companies: list
      .map((s) => {
        const b = brief(q[s]);
        return b ? { ...b, tv: tvSymbol(s, q[s]!.exchangeCode) } : null;
      })
      .filter(Boolean),
  });
});

// ---- single stock -------------------------------------------------------------
const newsCache = new Map<string, { at: number; items: unknown[] }>();

async function companyNews(name: string) {
  const key = name.toLowerCase();
  const hit = newsCache.get(key);
  if (hit && Date.now() - hit.at < 15 * 60 * 1000) return hit.items;
  // Short company name works better as a news query ("NVIDIA Corporation" → "NVIDIA").
  const short = name.replace(/,?\s+(Inc\.?|Corporation|Corp\.?|Limited|Ltd\.?|plc|PLC|AG|SE|S\.A\.|N\.V\.|Holdings?|Group|Co\.,?|A\/S|ASA|AB|PJSC|P\.J\.S\.C\.)\b.*$/i, '');
  const raw = await fetchNews(`"${short}" (stock OR shares OR earnings OR deal OR CEO)`, 7);
  const items = raw.slice(0, 15).map((a) => ({ title: a.title, source: a.source, url: a.url, publishedMs: a.publishedMs }));
  newsCache.set(key, { at: Date.now(), items });
  return items;
}

marketsRouter.get('/stock/:symbol', async (req: Request, res: Response) => {
  let symbol = String(req.params.symbol);
  // "XETR:RHM": open the matching Yahoo listing, or the chart alone when there is none.
  const direct = parseTv(symbol);
  if (direct) {
    const tv = `${direct.prefix}:${direct.ticker}`;
    const found = (await Promise.all(yahooCandidates(direct.prefix, direct.ticker).map((s) => quote(s)))).find(Boolean);
    if (!found) {
      const ex = exchangeByTv(direct.prefix);
      const name = curatedName(tv);
      res.json({
        symbol: tv,
        name: name ?? tv,
        currency: '',
        exchange: ex?.name ?? direct.prefix,
        type: '',
        price: null, change: null, changePct: null, dayHigh: null, dayLow: null, high52: null, low52: null, volume: null,
        time: 0,
        stale: false,
        digits: null,
        tv,
        widget: inWidget(tv),
        spot: false,
        iso3: name ? (ex?.iso3 ?? null) : null,
        closes: [],
        times: [],
      });
      return;
    }
    symbol = found.symbol;
  }
  if (!SYMBOL_RE.test(symbol)) {
    res.status(400).json({ error: 'bad symbol' });
    return;
  }
  const [h, q] = await Promise.all([history(symbol), quote(symbol)]);
  const base = q ?? h;
  if (!base) {
    res.status(404).json({ error: 'not found' });
    return;
  }
  const tv = tvSymbol(base.symbol, base.exchangeCode);
  res.json({
    symbol: base.symbol,
    name: base.name,
    currency: base.currency,
    exchange: base.exchange,
    type: base.type,
    price: base.price,
    change: base.change,
    changePct: base.changePct,
    dayHigh: base.dayHigh,
    dayLow: base.dayLow,
    high52: h?.high52 ?? base.high52,
    low52: h?.low52 ?? base.low52,
    volume: base.volume,
    time: base.time,
    stale: base.stale,
    digits: base.digits,
    tv,
    widget: inWidget(tv),
    spot: spotChart(base.symbol),
    iso3: homeOf(base.symbol, base.exchangeCode),
    closes: h?.closes ?? [],
    times: h?.times ?? [],
  });
});

// Company news is its own request: it waits in the shared Google News queue
// (every country sweep uses it), which must not hold up the price and chart.
const NEWS_WAIT_MS = 25000;
const newsWithin = (name: string, ms: number): Promise<unknown[] | null> =>
  Promise.race([
    companyNews(name).catch(() => null),
    new Promise<null>((r) => setTimeout(() => r(null), ms)),
  ]);

marketsRouter.get('/stock/:symbol/news', async (req: Request, res: Response) => {
  const symbol = String(req.params.symbol);
  const name = curatedName(symbol.toUpperCase()) ?? (SYMBOL_RE.test(symbol) ? (await quote(symbol))?.name : undefined);
  // null = not available right now (as opposed to [] = searched, nothing found).
  res.json({ items: name ? await newsWithin(name, NEWS_WAIT_MS) : [] });
});

interface StockNote {
  summary: string;
  drivers: string[];
  risks: string[];
  generatedAt: number;
}

type NoteResult = { status: number; body: unknown };
// Concurrent requests for the same note share one generation; a failure is
// remembered for a few minutes so a broken symbol can't trigger an LLM call per hit.
const noteInFlight = new Map<string, Promise<NoteResult>>();
const noteFailed = new Map<string, { until: number; result: NoteResult }>();
const NOTE_FAIL_MS = 5 * 60 * 1000;

marketsRouter.get('/stock/:symbol/ai', async (req: Request, res: Response) => {
  const symbol = String(req.params.symbol).toUpperCase();
  const lang = req.query.lang === 'de' ? 'de' : 'en';
  if (!SYMBOL_RE.test(symbol)) {
    res.status(400).json({ error: 'bad symbol' });
    return;
  }
  if (!llmEnabled()) {
    res.json({ note: null, ai: false });
    return;
  }
  const key = `stocknote:${symbol}:${lang}`;
  const failed = noteFailed.get(key);
  if (failed && failed.until > Date.now()) {
    res.status(failed.result.status).json(failed.result.body);
    return;
  }
  let p = noteInFlight.get(key);
  if (!p) {
    p = stockNote(symbol, lang, key)
      .catch((err): NoteResult => {
        console.error('[stock-note] failed', symbol, err);
        return { status: 500, body: { error: 'note failed' } };
      })
      .then((r) => {
        const ok = r.status === 200 && !!(r.body as { note?: unknown }).note;
        if (!ok) {
          noteFailed.set(key, { until: Date.now() + NOTE_FAIL_MS, result: r });
          if (noteFailed.size > 2000) noteFailed.delete(noteFailed.keys().next().value!);
        } else noteFailed.delete(key);
        return r;
      })
      .finally(() => noteInFlight.delete(key));
    noteInFlight.set(key, p);
  }
  const r = await p;
  res.status(r.status).json(r.body);
});

async function stockNote(symbol: string, lang: 'en' | 'de', key: string): Promise<NoteResult> {
  const have = await kvGet<StockNote>(key);
  if (have && Date.now() - have.value.generatedAt < 3 * 3600 * 1000) {
    return { status: 200, body: { note: have.value, ai: true } };
  }
  const h = await history(symbol);
  if (!h) return { status: 404, body: { error: 'not found' } };
  const news = ((await newsWithin(h.name, NEWS_WAIT_MS)) ?? []) as { title: string; source: string; publishedMs: number }[];
  const closes = h.closes;
  const perf = (days: number) =>
    closes.length > days ? (((closes[closes.length - 1] - closes[closes.length - 1 - days]) / closes[closes.length - 1 - days]) * 100).toFixed(1) : 'n/a';
  const data = [
    `${h.name} (${h.symbol}, ${h.exchange}), price ${h.price} ${h.currency}.`,
    `Change: 1 day ${h.changePct?.toFixed(2) ?? 'n/a'}%, 1 week ${perf(5)}%, 1 month ${perf(21)}%, 1 year ${perf(Math.min(250, closes.length - 1))}%.`,
    `52-week range ${h.low52} – ${h.high52}.`,
    'Recent headlines:',
    ...news.map((n) => `- ${new Date(n.publishedMs).toISOString().slice(0, 10)} [${n.source}] ${n.title}`),
  ].join('\n');
  const text = await chat(
    [
      {
        role: 'system',
        content:
          'You are a neutral equity analyst. Use ONLY the data given; do not invent figures or events. ' +
          'This is information, not investment advice — never tell the reader to buy or sell. ' +
          `Write in ${lang === 'de' ? 'German' : 'English'}. Reply with one JSON object only.`,
      },
      {
        role: 'user',
        content:
          'From the DATA, explain what is moving this stock. Return JSON with keys "summary" (2-3 sentences), ' +
          '"drivers" (2-4 short strings: what is pushing it), "risks" (2-3 short strings: what to watch).\n\nDATA:\n' +
          data,
      },
    ],
    { json: true, maxTokens: 700, temperature: 0.3, tag: 'stock-note' },
  );
  const j = parseJsonObject<Partial<StockNote>>(text);
  if (!j?.summary) return { status: 200, body: { note: have?.value ?? null, ai: true } };
  const list = (v: unknown) => (Array.isArray(v) ? v.map(String).filter(Boolean).slice(0, 4) : []);
  const note: StockNote = { summary: String(j.summary), drivers: list(j.drivers), risks: list(j.risks), generatedAt: Date.now() };
  await kvSet(key, note);
  return { status: 200, body: { note, ai: true } };
}
