// Draws live layers (military aircraft, ships, chokepoints, cyber) on a canvas
// over the SVG globe, using the globe's orthographic projection. Points on the
// far side of the globe are skipped. Ships and aircraft are small silhouettes
// rotated to their heading; with no heading they are a plain round mark.
import type * as d3 from 'd3';
import { LAYER_COLORS, SHIP_COLORS, SHIP_LEGEND, type LayerData, type LayerKey, type ShipKind, type ShipRow } from '../services/layers';
import { THREAT_COLORS, type ThreatLevel } from '../services/world';
import type { Picked } from '../state/LayersContext';

const RAD = Math.PI / 180;

// Same bands as the server's threat v2 scorer (scorer.ts BANDS), so a
// chokepoint and its country never disagree on the level for one score.
export function riskLevel(score: number | null): ThreatLevel {
  if (score == null || score < 25) return 'Stable';
  if (score < 40) return 'Guarded';
  if (score < 55) return 'Elevated';
  if (score < 75) return 'High';
  return 'Severe';
}

/** No score yet is grey, not "Stable" green: unknown must not read as safe. */
export const NO_DATA_COLOR = '#7d8696';
export const riskColor = (score: number | null): string =>
  score == null ? NO_DATA_COLOR : THREAT_COLORS[riskLevel(score)];

interface View {
  proj: d3.GeoProjection;
  rotation: [number, number];
  k: number;
}

/** Returns a function mapping [lon, lat] to screen [x, y], or null when hidden. */
function projector(v: View) {
  const lon0 = -v.rotation[0] * RAD;
  const lat0 = -v.rotation[1] * RAD;
  const cx = Math.cos(lat0) * Math.cos(lon0);
  const cy = Math.cos(lat0) * Math.sin(lon0);
  const cz = Math.sin(lat0);
  return (lon: number, lat: number): [number, number] | null => {
    const la = lat * RAD;
    const lo = lon * RAD;
    const cl = Math.cos(la);
    const dot = cl * Math.cos(lo) * cx + cl * Math.sin(lo) * cy + Math.sin(la) * cz;
    if (dot < 0.02) return null; // behind the globe (or on the rim)
    return v.proj([lon, lat]) as [number, number] | null;
  };
}

// Silhouettes in unit coordinates, nose / bow at (0, -1), y pointing down the screen.
// Ship: top view of a hull with a pointed bow and square stern.
export const HULL: [number, number][] = [
  [0, -1],
  [0.36, -0.35],
  [0.36, 1],
  [-0.36, 1],
  [-0.36, -0.35],
];
// Aircraft: fuselage, swept wings and tailplane.
export const PLANE: [number, number][] = [
  [0, -1],
  [0.11, -0.78],
  [0.11, -0.22],
  [0.95, 0.2],
  [0.95, 0.34],
  [0.11, 0.14],
  [0.08, 0.62],
  [0.38, 0.84],
  [0.38, 0.96],
  [0, 0.88],
  [-0.38, 0.96],
  [-0.38, 0.84],
  [-0.08, 0.62],
  [-0.11, 0.14],
  [-0.95, 0.34],
  [-0.95, 0.2],
  [-0.11, -0.22],
  [-0.11, -0.78],
];

/** Adds `shape`, scaled by `size` (half-length in px) and turned `ang` radians clockwise, at x, y. */
function addShape(path: Path2D, shape: [number, number][], x: number, y: number, ang: number, size: number) {
  const c = Math.cos(ang) * size;
  const s = Math.sin(ang) * size;
  for (let i = 0; i < shape.length; i++) {
    const [px, py] = shape[i];
    const sx = x + px * c - py * s;
    const sy = y + px * s + py * c;
    if (i === 0) path.moveTo(sx, sy);
    else path.lineTo(sx, sy);
  }
  path.closePath();
}

function addDot(path: Path2D, x: number, y: number, r: number) {
  path.moveTo(x + r, y);
  path.arc(x, y, r, 0, Math.PI * 2);
}

/**
 * Screen angle (radians, clockwise from up) of a compass bearing at lon/lat.
 * North is only straight up at the centre of the globe, so it is measured by
 * projecting a point a little to the north.
 */
function screenBearing(p: ReturnType<typeof projector>, lon: number, lat: number, at: [number, number], deg: number): number {
  const d = lat > 89 ? -0.05 : 0.05;
  const q = p(lon, lat + d);
  if (!q) return deg * RAD;
  const north = Math.atan2(q[0] - at[0], at[1] - q[1]) + (d < 0 ? Math.PI : 0);
  return north + deg * RAD;
}

// Icon half-lengths (px) grow with zoom but more slowly than the map, so a
// world view stays uncluttered and a close view stays readable. hitTest uses
// the same sizes, so the clickable area follows the drawn icon.
const shipSize = (k: number) => Math.min(8, 3 * Math.pow(k, 0.4));
const planeSize = (k: number) => Math.min(11, 5.5 * Math.pow(k, 0.4));
const BIG_SHIP = 1.3; // military and coast-guard hulls are drawn larger

/**
 * Direction a ship points: true heading when sent, else course over ground
 * while it is moving (≥ 0.5 kn). null = unknown, drawn as a round mark.
 */
export const shipDir = (s: ShipRow): number | null => s[8] ?? (s[3] != null && (s[4] ?? 0) >= 0.5 ? s[3] : null);

// Drawing order: the categories later in SHIP_LEGEND are drawn first, so military is on top.
const SHIP_ORDER: ShipKind[] = [...SHIP_LEGEND].reverse();
const legendKind = (k: ShipKind): ShipKind => (SHIP_LEGEND.includes(k) ? k : 'other');

export function drawOverlay(
  ctx: CanvasRenderingContext2D,
  v: View,
  on: Record<LayerKey, boolean>,
  data: Partial<LayerData>,
  picked: Picked | null,
  lang: string,
) {
  const p = projector(v);

  if (on.ships && data.ships) {
    // Thousands of ships: one path per category, filled and outlined once,
    // instead of a style change and fill per ship.
    const size = shipSize(v.k);
    const paths = new Map<ShipKind, Path2D>();
    for (const sh of data.ships.items) {
      const pt = p(sh[2], sh[1]);
      if (!pt) continue;
      const kind = legendKind(sh[6]);
      let path = paths.get(kind);
      if (!path) paths.set(kind, (path = new Path2D()));
      const sz = kind === 'military' || kind === 'lawenf' ? size * BIG_SHIP : size;
      const dir = shipDir(sh);
      if (dir == null) addDot(path, pt[0], pt[1], sz * 0.42);
      else addShape(path, HULL, pt[0], pt[1], screenBearing(p, sh[2], sh[1], pt, dir), sz);
    }
    ctx.lineWidth = 0.7;
    ctx.strokeStyle = 'rgba(5,10,20,0.75)';
    for (const kind of SHIP_ORDER) {
      const path = paths.get(kind);
      if (!path) continue;
      ctx.fillStyle = SHIP_COLORS[kind];
      ctx.fill(path);
      ctx.stroke(path);
    }
  }

  if (on.cyber && data.cyber) {
    for (const c of data.cyber.items) {
      const pt = p(c.lon, c.lat);
      if (!pt) continue;
      const r = 3 + Math.sqrt(c.count) * 1.7;
      ctx.beginPath();
      ctx.arc(pt[0], pt[1], r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(176, 124, 255, 0.28)';
      ctx.fill();
      ctx.strokeStyle = LAYER_COLORS.cyber;
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
  }

  if (on.aircraft && data.aircraft) {
    const size = planeSize(v.k);
    const path = new Path2D();
    for (const a of data.aircraft.items) {
      const pt = p(a[2], a[1]);
      if (!pt) continue;
      // No track reported: a round mark rather than a plane pointing north.
      if (a[3] == null) addDot(path, pt[0], pt[1], size * 0.32);
      else addShape(path, PLANE, pt[0], pt[1], screenBearing(p, a[2], a[1], pt, a[3]), size);
    }
    ctx.fillStyle = LAYER_COLORS.aircraft;
    ctx.strokeStyle = 'rgba(5,10,20,0.8)';
    ctx.lineWidth = 0.8;
    ctx.fill(path);
    ctx.stroke(path);
  }

  if (on.chokepoints && data.chokepoints) {
    ctx.font = '700 10px "Hanken Grotesk", system-ui, sans-serif';
    for (const c of data.chokepoints.items) {
      const pt = p(c.lon, c.lat);
      if (!pt) continue;
      const col = riskColor(c.risk);
      ctx.save();
      ctx.translate(pt[0], pt[1]);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = col;
      ctx.strokeStyle = '#0b1220';
      ctx.lineWidth = 1.5;
      ctx.fillRect(-4.5, -4.5, 9, 9);
      ctx.strokeRect(-4.5, -4.5, 9, 9);
      ctx.restore();
      if (v.k >= 1.4) {
        const label = lang === 'de' ? c.nameDe : c.name;
        ctx.fillStyle = 'rgba(8,14,28,0.75)';
        const w = ctx.measureText(label).width + 8;
        ctx.fillRect(pt[0] + 8, pt[1] - 8, w, 15);
        ctx.fillStyle = '#f3f6fb';
        ctx.fillText(label, pt[0] + 12, pt[1] + 3);
      }
    }
  }

  // Highlight the clicked item.
  if (picked) {
    const at = pickedLonLat(picked, data);
    const pt = at && p(at[0], at[1]);
    if (pt) {
      ctx.beginPath();
      ctx.arc(pt[0], pt[1], 10, 0, Math.PI * 2);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }
}

// A picked item is remembered by a stable key, not its position in the list:
// each refresh reorders the rows, and an index would then point at another
// aircraft or ship.
const ID: { [K in LayerKey]: (it: LayerData[K]['items'][number]) => string } = {
  aircraft: (a) => a[0],
  ships: (s) => String(s[0]),
  chokepoints: (c) => c.id,
  cyber: (c) => c.iso3,
};

export function pickOf<K extends LayerKey>(layer: K, item: LayerData[K]['items'][number]): Picked {
  return { layer, id: ID[layer](item) };
}

/** Current row of the picked item, or undefined once it has left the feed. */
export function findPicked<K extends LayerKey>(
  picked: Picked & { layer: K },
  data: Partial<LayerData>,
): LayerData[K]['items'][number] | undefined {
  const items = data[picked.layer]?.items as LayerData[K]['items'][number][] | undefined;
  const key = ID[picked.layer];
  return items?.find((it) => key(it) === picked.id);
}

export function pickedLonLat(picked: Picked, data: Partial<LayerData>): [number, number] | null {
  switch (picked.layer) {
    case 'aircraft': {
      const a = findPicked(picked, data);
      return a ? [a[2], a[1]] : null;
    }
    case 'ships': {
      const s = findPicked(picked, data);
      return s ? [s[2], s[1]] : null;
    }
    case 'chokepoints': {
      const c = findPicked(picked, data);
      return c ? [c.lon, c.lat] : null;
    }
    case 'cyber': {
      const c = findPicked(picked, data);
      return c ? [c.lon, c.lat] : null;
    }
  }
}

/** Nearest item under the pointer, top layer first. */
export function hitTest(
  x: number,
  y: number,
  v: View,
  on: Record<LayerKey, boolean>,
  data: Partial<LayerData>,
): Picked | null {
  const p = projector(v);
  const near = <T,>(items: T[] | undefined, at: (i: T) => [number, number], radius: number) => {
    if (!items) return -1;
    let best = -1;
    let bestD = radius * radius;
    items.forEach((it, idx) => {
      const ll = at(it);
      const pt = p(ll[0], ll[1]);
      if (!pt) return;
      const d = (pt[0] - x) ** 2 + (pt[1] - y) ** 2;
      if (d < bestD) {
        bestD = d;
        best = idx;
      }
    });
    return best;
  };
  let i: number;
  if (on.chokepoints && (i = near(data.chokepoints?.items, (c) => [c.lon, c.lat], 11)) >= 0) return pickOf('chokepoints', data.chokepoints!.items[i]);
  // Hit radius = the largest drawn half-length plus a little slack, never below
  // the old fixed radii (9 px aircraft, 7 px ships).
  const planeHit = Math.max(9, planeSize(v.k) + 2);
  const shipHit = Math.max(7, shipSize(v.k) * BIG_SHIP + 2);
  if (on.aircraft && (i = near(data.aircraft?.items, (a) => [a[2], a[1]], planeHit)) >= 0) return pickOf('aircraft', data.aircraft!.items[i]);
  if (on.ships && (i = near(data.ships?.items, (s) => [s[2], s[1]], shipHit)) >= 0) return pickOf('ships', data.ships!.items[i]);
  if (on.cyber && data.cyber) {
    const items = data.cyber.items;
    let best = -1;
    let bestD = Infinity;
    items.forEach((c, idx) => {
      const pt = p(c.lon, c.lat);
      if (!pt) return;
      const r = 3 + Math.sqrt(c.count) * 1.7 + 3;
      const d = Math.hypot(pt[0] - x, pt[1] - y);
      if (d < r && d < bestD) {
        bestD = d;
        best = idx;
      }
    });
    if (best >= 0) return pickOf('cyber', items[best]);
  }
  return null;
}
