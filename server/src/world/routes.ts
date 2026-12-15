// API surface for the neutral, all-country world monitor.
//   GET /api/world            → country index, per-country threat map, World Tension
//   GET /api/world/hotspots   → latest flagged headlines across all countries
//   GET /api/country/:iso3    → full country profile (facts, government, weather,
//                                FX, economy, threat + headlines)
import express, { type Request, type Response } from 'express';
import path from 'node:path';
import { createRequire } from 'node:module';
import { BY_ISO3, COUNTRY_LIST, TRACKED, atlasIndex } from './countryIndex';
import { ensurePulse, latestFlagged, threatMap, worldTension } from './sweep';
import { getGovernment, getIndicators, getUsdRates, getWeather } from './sources';
import { feed, type FeedQuery } from './feed';
import { telegramStatus } from './telegram';
import { getCountryBrief, getWorldBrief, type Lang } from './briefs';
import { answer, rateLimited, type ChatTurn } from './chat';
import { llmEnabled } from '../providers/llm';
import { getChanges, getChangesSummary } from './changes';
import { getBreaking } from './breaking';

const require = createRequire(import.meta.url);

export const worldRouter = express.Router();

const INDEX = COUNTRY_LIST.map((c) => ({
  iso3: c.iso3,
  name: c.name,
  nameDe: c.nameDe,
  flag: c.flag,
  region: c.region,
  subregion: c.subregion,
}));
const ATLAS = atlasIndex();

worldRouter.get('/world', (_req: Request, res: Response) => {
  res.json({ index: INDEX, atlas: ATLAS, threat: threatMap(), tension: worldTension() });
});

worldRouter.get('/world/hotspots', (_req: Request, res: Response) => {
  res.json({ items: latestFlagged(40) });
});

// "What changed today": deterministic digest vs about 24 h ago, plus an optional
// AI-generated summary written only from the digest items (world/changes.ts).
worldRouter.get('/world/changes', async (req: Request, res: Response) => {
  try {
    const digest = await getChanges();
    const lang = req.query.lang === 'de' ? 'de' : 'en';
    const { summary, generating } = await getChangesSummary(digest, lang);
    res.json({ ...digest, ai: { enabled: llmEnabled(), summary, generating } });
  } catch (err) {
    console.error('[changes] digest failed', (err as Error).message);
    res.status(500).json({ error: 'digest failed' });
  }
});

// "Breaking": the most important stories of the last hours, one per incident,
// straight from ingested news with each item's own publisher, link and time (world/breaking.ts).
worldRouter.get('/world/breaking', async (_req: Request, res: Response) => {
  try {
    res.json(await getBreaking());
  } catch (err) {
    console.error('[breaking] selection failed', (err as Error).message);
    res.status(500).json({ error: 'breaking failed' });
  }
});

const settle = async <T>(p: Promise<T>): Promise<T | null> => {
  try {
    return await p;
  } catch {
    return null;
  }
};

worldRouter.get('/country/:iso3', async (req: Request, res: Response) => {
  const iso3 = String(req.params.iso3).toUpperCase();
  const meta = BY_ISO3[iso3];
  if (!meta) {
    res.status(404).json({ error: 'unknown country' });
    return;
  }

  // Fast part only: Wikidata (slow when cold) comes from /country/:iso3/gov.
  // Kick it off now so it is usually warm by the time the client asks.
  void settle(getGovernment(iso3));
  const [indicators, fx, pulse] = await Promise.all([
    settle(getIndicators(iso3)),
    settle(getUsdRates()),
    settle(ensurePulse(iso3)),
  ]);

  const currency = meta.currencies[0];
  const rate = currency && fx?.rates[currency.code];

  res.json({
    meta,
    government: null,
    indicators,
    weather: null,
    weatherAt: meta.capital || meta.name,
    fx:
      currency && rate
        ? { code: currency.code, name: currency.name, symbol: currency.symbol, perUsd: rate, usd: 1 / rate, updatedAt: fx!.updatedAt }
        : null,
    threat: pulse?.threat ?? null,
    headlines: pulse?.headlines ?? [],
    pulseAt: pulse?.updatedAt ?? null,
  });
});

// Slow part: government (Wikidata) + weather at the capital it names.
worldRouter.get('/country/:iso3/gov', async (req: Request, res: Response) => {
  const iso3 = String(req.params.iso3).toUpperCase();
  const meta = BY_ISO3[iso3];
  if (!meta) {
    res.status(404).json({ error: 'unknown country' });
    return;
  }
  const gov = await settle(getGovernment(iso3));
  const lat = gov?.capital?.lat ?? meta.latlng[0];
  const lon = gov?.capital?.lon ?? meta.latlng[1];
  const weather = await settle(getWeather(lat, lon));
  res.json({
    government: gov,
    weather,
    weatherAt: gov?.capital?.name ?? (meta.capital || meta.name),
  });
});

// Country flags (SVG, bundled with world-countries) — emoji flags don't render on Windows.
const FLAG_DIR = path.join(path.dirname(require.resolve('world-countries/package.json')), 'data');
worldRouter.get('/flags/:iso3.svg', (req: Request, res: Response) => {
  const iso3 = String(req.params.iso3).toUpperCase();
  if (!BY_ISO3[iso3]) {
    res.status(404).end();
    return;
  }
  res.set('Cache-Control', 'public, max-age=604800, immutable');
  res.type('image/svg+xml').sendFile(path.join(FLAG_DIR, `${iso3.toLowerCase()}.svg`), (err) => {
    if (err && !res.headersSent) res.status(404).end();
  });
});

// ---- Phase 2: live feed, Telegram, AI briefs, chat --------------------------
const asLang = (v: unknown): Lang => (v === 'de' ? 'de' : 'en');
const CATS = new Set(['conflict', 'terror', 'unrest', 'crisis', 'escalation', 'flagged']);

worldRouter.get('/feed', (req: Request, res: Response) => {
  const q = req.query;
  const kind = q.kind === 'telegram' || q.kind === 'news' ? q.kind : 'all';
  const category = typeof q.cat === 'string' && CATS.has(q.cat) ? (q.cat as FeedQuery['category']) : undefined;
  res.json({
    items: feed({
      iso3: typeof q.iso3 === 'string' ? q.iso3.toUpperCase() : undefined,
      kind,
      category,
      q: typeof q.q === 'string' ? q.q.slice(0, 100) : undefined,
      limit: Number(q.limit) || 150,
      sinceMs: Number(q.since) || undefined,
    }),
  });
});

worldRouter.get('/telegram/status', (_req: Request, res: Response) => {
  res.json({ channels: telegramStatus() });
});

worldRouter.get('/brief/world', async (req: Request, res: Response) => {
  res.json({ ...(await getWorldBrief(asLang(req.query.lang))), ai: llmEnabled() });
});

// Only countries the sweep tracks get AI briefs; concurrent requests for the same
// brief share one lookup instead of each starting a sweep + LLM call.
const TRACKED_ISO3 = new Set(TRACKED.map((c) => c.iso3));
const briefInFlight = new Map<string, Promise<unknown>>();
worldRouter.get('/brief/country/:iso3', async (req: Request, res: Response) => {
  const iso3 = String(req.params.iso3).toUpperCase();
  if (!/^[A-Z]{3}$/.test(iso3) || !TRACKED_ISO3.has(iso3)) {
    res.status(404).json({ error: 'unknown country' });
    return;
  }
  const lang = asLang(req.query.lang);
  const key = `${iso3}:${lang}`;
  let p = briefInFlight.get(key);
  if (!p) {
    p = (async () => {
      await ensurePulse(iso3);
      return getCountryBrief(iso3, lang);
    })().finally(() => briefInFlight.delete(key));
    briefInFlight.set(key, p);
  }
  try {
    res.json({ brief: await p, ai: llmEnabled() });
  } catch (err) {
    console.error('[brief] country brief failed', iso3, err);
    res.status(500).json({ error: 'brief failed' });
  }
});

worldRouter.post('/chat', async (req: Request, res: Response) => {
  if (!llmEnabled()) {
    res.status(503).json({ error: 'AI is not configured on this server.' });
    return;
  }
  const limited = rateLimited(req.ip ?? 'unknown');
  if (limited) {
    res.status(429).json({ error: limited });
    return;
  }
  const body = (req.body ?? {}) as { messages?: unknown; iso3?: unknown; lang?: unknown };
  const turns: ChatTurn[] = (Array.isArray(body.messages) ? body.messages : [])
    .filter(
      (m): m is ChatTurn =>
        !!m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim().length > 0,
    )
    .slice(-12);
  if (!turns.length || turns[turns.length - 1].role !== 'user') {
    res.status(400).json({ error: 'Send at least one user message.' });
    return;
  }
  const iso3 = typeof body.iso3 === 'string' && BY_ISO3[body.iso3.toUpperCase()] ? body.iso3.toUpperCase() : undefined;
  const reply = await answer(turns, { iso3, lang: asLang(body.lang) });
  if (!reply) {
    res.status(502).json({ error: 'The AI didn’t answer — try again in a moment.' });
    return;
  }
  res.json({ reply });
});
