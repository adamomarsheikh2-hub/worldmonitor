// Live map layers + cyber.
//   GET /api/layers/aircraft      military aircraft (adsb.lol + adsb.fi)
//   GET /api/layers/ships         AIS ships: military worldwide + all ships in conflict zones (zones.ts)
//   GET /api/layers/chokepoints   maritime chokepoints with live risk
//   GET /api/layers/cyber         ransomware victims per country (30 days)
//   GET /api/cyber                KEV + recent victims + top gangs
//   GET /api/cyber/country/:iso3  victims + cyber news for one country
import express, { type Request, type Response } from 'express';
import { aircraft, startAircraft } from './aircraft';
import { shipsDemand, shipsLayer, shipsNear, startShips } from './ships';
import { chokepoints } from './chokepoints';
import { cyberByCountry, cyberCountry, cyberOverview, startCyber } from './cyber';
import { BY_ISO3 } from '../world/countryIndex';

export const layersRouter = express.Router();

export function startLayers(): void {
  startAircraft();
  // The commercial "All flights" layer was dropped on 2026-12-15 (the user wants
  // military aircraft only). flights.ts is kept but not started, so the adsb.fi
  // circle tiling and OpenSky polling no longer run; adsb.fi /v2/mil still does.
  startShips();
  startCyber();
}

const short = (res: Response, seconds: number) => res.set('Cache-Control', `public, max-age=${seconds}`);

layersRouter.get('/layers/aircraft', (_req: Request, res: Response) => {
  short(res, 30).json(aircraft());
});
layersRouter.get('/layers/ships', (_req: Request, res: Response) => {
  shipsDemand();
  short(res, 60).json(shipsLayer());
});
layersRouter.get('/layers/chokepoints', (_req: Request, res: Response) => {
  short(res, 120).json({ items: chokepoints().map((c) => ({ ...c, ships: shipsNear(c.lat, c.lon) })) });
});
layersRouter.get('/layers/cyber', (_req: Request, res: Response) => {
  const by = cyberByCountry();
  const items = Object.entries(by)
    .map(([iso3, v]) => {
      const m = BY_ISO3[iso3];
      return m ? { iso3, lat: m.latlng[0], lon: m.latlng[1], ...v } : null;
    })
    .filter(Boolean);
  short(res, 300).json({ items, updatedAt: cyberOverview().victimsAt });
});
layersRouter.get('/cyber', (_req: Request, res: Response) => {
  short(res, 300).json(cyberOverview());
});
layersRouter.get('/cyber/country/:iso3', async (req: Request, res: Response) => {
  const iso3 = String(req.params.iso3).toUpperCase();
  if (!BY_ISO3[iso3]) {
    res.status(404).json({ error: 'unknown country' });
    return;
  }
  res.json(await cyberCountry(iso3));
});
