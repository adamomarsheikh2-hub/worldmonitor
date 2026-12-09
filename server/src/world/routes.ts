// API surface for the neutral, all-country world monitor.
//   GET /api/world            → country index, per-country threat map, World Tension
//   GET /api/world/hotspots   → latest flagged headlines across all countries
//   GET /api/country/:iso3    → full country profile (facts, government, weather,
//                                FX, economy, threat + headlines)
import express, { type Request, type Response } from 'express';
import path from 'node:path';
import { createRequire } from 'node:module';
import { BY_ISO3, COUNTRY_LIST, atlasIndex } from './countryIndex';
import { ensurePulse, latestFlagged, threatMap, worldTension } from './sweep';
import { getGovernment, getIndicators, getUsdRates, getWeather } from './sources';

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
