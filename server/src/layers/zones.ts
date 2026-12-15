// Conflict and war-risk sea zones for the ships layer: the one place to edit
// which waters show EVERY vessel. Outside these zones the layer shows only
// military and coast-guard vessels (see ships.ts shipsLayer()).
//
// Each zone is polled with Open Waters area queries (openwaters.ts pollOw), one
// per box. Boxes are [minLat, minLon, maxLat, maxLon] and each stays under the
// anonymous 100 sq° cap per query.
//
// Risk, like the chokepoints' (chokepoints.ts), is the highest live threat
// score among the zone's countries plus the countries of its linked chokepoints.
//  - `always: true`: a standing war-risk shipping area named by the user; shown
//    whatever today's news score is. Risk is still reported.
//  - otherwise the zone is shown (and polled) only while risk >= MIN_RISK, the
//    "Elevated" band of the threat scorer (scorer.ts BANDS, overlay.ts riskLevel).
//
// Free terrestrial AIS has no receivers in parts of these zones: the Red Sea
// south of Jeddah, Bab el-Mandeb and the Kerch Strait / Sea of Azov come back
// empty (docs/providers/ais.md, "Coverage per chokepoint").
import { CHOKEPOINTS } from './chokepoints';
import { threatMap } from '../world/sweep';

export type Box = [minLat: number, minLon: number, maxLat: number, maxLon: number];

export interface Zone {
  id: string;
  name: string;
  nameDe: string;
  countries: string[];
  chokepoints: string[];
  always: boolean;
  boxes: Box[];
}

export const MIN_RISK = 40;

export const ZONES: Zone[] = [
  {
    id: 'gulf',
    name: 'Persian Gulf & Hormuz',
    nameDe: 'Persischer Golf & Hormus',
    countries: ['IRN', 'IRQ', 'KWT', 'SAU', 'BHR', 'QAT', 'ARE', 'OMN'],
    chokepoints: ['hormuz'],
    always: true,
    boxes: [
      [23.5, 47.5, 30.5, 52.5], // northern and central Gulf
      [22.0, 52.5, 27.5, 60.5], // southern Gulf, Strait of Hormuz, Gulf of Oman
    ],
  },
  {
    id: 'redsea',
    name: 'Red Sea & Gulf of Aden',
    nameDe: 'Rotes Meer & Golf von Aden',
    countries: ['YEM', 'SDN', 'ERI', 'DJI', 'SOM', 'EGY', 'SAU'],
    chokepoints: ['babelmandeb', 'suez'],
    always: true,
    boxes: [
      [24.0, 32.0, 30.0, 38.0], // northern Red Sea, Gulfs of Suez and Aqaba
      [17.0, 36.0, 24.0, 42.0], // central Red Sea
      [11.5, 40.0, 17.0, 45.0], // southern Red Sea, Bab el-Mandeb
      [10.5, 45.0, 15.5, 51.5], // Gulf of Aden
    ],
  },
  {
    id: 'blacksea',
    name: 'Black Sea & Sea of Azov',
    nameDe: 'Schwarzes & Asowsches Meer',
    countries: ['UKR', 'RUS', 'TUR', 'ROU', 'BGR', 'GEO'],
    chokepoints: ['bosporus', 'kerch'],
    always: true,
    boxes: [
      [40.8, 27.3, 47.0, 35.0], // western Black Sea, Odesa, Crimea
      [40.5, 35.0, 47.5, 42.0], // eastern Black Sea, Kerch, Azov
    ],
  },
  {
    id: 'eastmed',
    name: 'Eastern Mediterranean (Israel, Gaza, Lebanon, Syria)',
    nameDe: 'Östliches Mittelmeer (Israel, Gaza, Libanon, Syrien)',
    countries: ['ISR', 'PSE', 'LBN', 'SYR', 'CYP'],
    chokepoints: [],
    always: true,
    boxes: [[31.0, 32.5, 37.0, 36.5]],
  },
  {
    id: 'taiwan',
    name: 'Taiwan Strait',
    nameDe: 'Taiwanstraße',
    countries: ['TWN', 'CHN'],
    chokepoints: ['taiwan'],
    always: true,
    boxes: [[21.5, 117.0, 26.5, 122.5]],
  },
  // Shown only while the threat score is Elevated or higher. All three are on
  // the insurers' Joint War Committee listed areas.
  {
    id: 'guinea',
    name: 'Gulf of Guinea',
    nameDe: 'Golf von Guinea',
    countries: ['NGA', 'CMR', 'GNQ', 'BEN', 'TGO', 'GHA'],
    chokepoints: [],
    always: false,
    boxes: [[-1.0, 1.0, 7.0, 10.0]],
  },
  {
    id: 'libya',
    name: 'Off Libya',
    nameDe: 'Vor Libyen',
    countries: ['LBY'],
    chokepoints: [],
    always: false,
    boxes: [[30.5, 10.5, 34.0, 25.5]],
  },
  {
    id: 'venezuela',
    name: 'Off Venezuela',
    nameDe: 'Vor Venezuela',
    countries: ['VEN'],
    chokepoints: [],
    always: false,
    boxes: [[9.5, -73.0, 13.5, -60.0]],
  },
];

export interface ZoneState extends Zone {
  risk: number | null;
  active: boolean;
}

/** Every zone with its live risk and whether it is shown now. */
export function zoneStates(): ZoneState[] {
  const tm = threatMap();
  return ZONES.map((z) => {
    const isos = new Set(z.countries);
    for (const id of z.chokepoints) for (const iso of CHOKEPOINTS.find((c) => c.id === id)?.countries ?? []) isos.add(iso);
    const scores = [...isos].map((iso) => tm[iso]?.score).filter((s): s is number => typeof s === 'number');
    const risk = scores.length ? Math.max(...scores) : null;
    return { ...z, risk, active: z.always || (risk != null && risk >= MIN_RISK) };
  });
}

export const inBox = (lat: number, lon: number, b: Box) => lat >= b[0] && lat <= b[2] && lon >= b[1] && lon <= b[3];

/** Id of the first zone in `zones` containing the point, or null. */
export function zoneOf(lat: number, lon: number, zones: Zone[]): string | null {
  for (const z of zones) for (const b of z.boxes) if (inBox(lat, lon, b)) return z.id;
  return null;
}
