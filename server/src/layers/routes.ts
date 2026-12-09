// Live map layers + cyber.
//   GET /api/layers/aircraft      military aircraft (adsb.lol)
//   GET /api/layers/flights       all flights (OpenSky, ~15 min old)
//   GET /api/layers/ships         AIS ships (Baltic keyless; global with AISSTREAM_API_KEY)
//   GET /api/layers/chokepoints   maritime chokepoints with live risk
//   GET /api/layers/cyber         ransomware victims per country (30 days)
//   GET /api/cyber                KEV + recent victims + top gangs
//   GET /api/cyber/country/:iso3  victims + cyber news for one country
import express, { type Request, type Response } from 'express';
import { aircraft, startAircraft } from './aircraft';
import { flights, startFlights } from './flights';
import { shipsLayer, shipsNear, startShips } from './ships';
import { chokepoints } from './chokepoints';
import { cyberByCountry, cyberCountry, cyberOverview, startCyber } from './cyber';
import { BY_ISO3 } from '../world/countryIndex';

export const layersRouter = express.Router();

export function startLayers(): void {
  startAircraft();
  startFlights();
  startShips();
  startCyber();
}

const short = (res: Response, seconds: number) => res.set('Cache-Control', `public, max-age=${seconds}`);

layersRouter.get('/layers/aircraft', (_req: Request, res: Response) => {
  short(res, 30).json(aircraft());
});
layersRouter.get('/layers/flights', (_req: Request, res: Response) => {
  short(res, 120).json(flights());
});
layersRouter.get('/layers/ships', (_req: Request, res: Response) => {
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
