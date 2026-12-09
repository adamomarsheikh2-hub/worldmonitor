// Strategic maritime chokepoints. Risk is the highest threat score among the
// countries bordering each one (from the live news sweep).
import { threatMap } from '../world/sweep';

export interface Chokepoint {
  id: string;
  name: string;
  nameDe: string;
  lat: number;
  lon: number;
  countries: string[];
  note: string;
  noteDe: string;
}

export const CHOKEPOINTS: Chokepoint[] = [
  { id: 'hormuz', name: 'Strait of Hormuz', nameDe: 'Straße von Hormus', lat: 26.6, lon: 56.3, countries: ['IRN', 'OMN', 'ARE'], note: 'Gulf oil and LNG exports — roughly a fifth of the world’s oil passes here.', noteDe: 'Öl- und LNG-Exporte des Golfs – rund ein Fünftel des Welt-Öls.' },
  { id: 'babelmandeb', name: 'Bab el-Mandeb', nameDe: 'Bab al-Mandab', lat: 12.6, lon: 43.3, countries: ['YEM', 'DJI', 'ERI'], note: 'Southern gate of the Red Sea and Suez route; exposed to Houthi attacks on shipping.', noteDe: 'Südtor des Roten Meeres; Huthi-Angriffe auf Schiffe.' },
  { id: 'suez', name: 'Suez Canal', nameDe: 'Suezkanal', lat: 30.6, lon: 32.35, countries: ['EGY'], note: 'Shortest Europe–Asia sea route.', noteDe: 'Kürzeste Seeroute Europa–Asien.' },
  { id: 'malacca', name: 'Strait of Malacca', nameDe: 'Straße von Malakka', lat: 2.5, lon: 101.3, countries: ['MYS', 'IDN', 'SGP'], note: 'Main route between the Indian Ocean and East Asia; heavy tanker traffic to China, Japan and Korea.', noteDe: 'Hauptroute Indischer Ozean–Ostasien; viel Tankerverkehr.' },
  { id: 'taiwan', name: 'Taiwan Strait', nameDe: 'Taiwanstraße', lat: 24.5, lon: 119.5, countries: ['TWN', 'CHN'], note: 'Busy container lane next to the world’s main chip supplier; military tension.', noteDe: 'Containerroute neben dem wichtigsten Chip-Lieferanten; militärische Spannungen.' },
  { id: 'bosporus', name: 'Bosporus', nameDe: 'Bosporus', lat: 41.1, lon: 29.05, countries: ['TUR', 'UKR', 'RUS'], note: 'Only sea link between the Black Sea and the Mediterranean; grain and oil exports.', noteDe: 'Einzige Verbindung Schwarzes Meer–Mittelmeer; Getreide und Öl.' },
  { id: 'kerch', name: 'Kerch Strait', nameDe: 'Straße von Kertsch', lat: 45.3, lon: 36.5, countries: ['UKR', 'RUS'], note: 'Entrance to the Sea of Azov, in the Russia–Ukraine war zone.', noteDe: 'Zugang zum Asowschen Meer, im Kriegsgebiet.' },
  { id: 'panama', name: 'Panama Canal', nameDe: 'Panamakanal', lat: 9.1, lon: -79.7, countries: ['PAN'], note: 'Atlantic–Pacific shortcut; capacity limited by drought.', noteDe: 'Abkürzung Atlantik–Pazifik; durch Dürre begrenzt.' },
  { id: 'gibraltar', name: 'Strait of Gibraltar', nameDe: 'Straße von Gibraltar', lat: 35.95, lon: -5.6, countries: ['ESP', 'MAR'], note: 'Atlantic entrance to the Mediterranean.', noteDe: 'Atlantik-Zugang zum Mittelmeer.' },
  { id: 'dover', name: 'Strait of Dover', nameDe: 'Straße von Dover', lat: 51.0, lon: 1.4, countries: ['GBR', 'FRA'], note: 'World’s busiest shipping lane.', noteDe: 'Meistbefahrene Schifffahrtsstraße der Welt.' },
  { id: 'danish', name: 'Danish Straits', nameDe: 'Dänische Meerengen', lat: 55.7, lon: 11.0, countries: ['DNK', 'SWE'], note: 'Baltic Sea outlet; Russian oil exports and undersea-cable incidents.', noteDe: 'Ostsee-Ausgang; russische Ölexporte und Kabelvorfälle.' },
  { id: 'goodhope', name: 'Cape of Good Hope', nameDe: 'Kap der Guten Hoffnung', lat: -34.4, lon: 18.5, countries: ['ZAF'], note: 'Long way round when the Red Sea is unsafe.', noteDe: 'Umweg, wenn das Rote Meer unsicher ist.' },
];

export function chokepoints() {
  const tm = threatMap();
  return CHOKEPOINTS.map((c) => {
    const scores = c.countries.map((iso) => tm[iso]?.score).filter((s): s is number => typeof s === 'number');
    const risk = scores.length ? Math.max(...scores) : null;
    return { ...c, risk };
  });
}
