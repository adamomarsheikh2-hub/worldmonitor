// Draws live layers (military aircraft, ships, chokepoints, cyber) on a canvas
// over the SVG globe, using the globe's orthographic projection. Points on the
// far side of the globe are skipped. Ships and aircraft are small silhouettes
// rotated to their heading; with no heading they are a plain round mark.
import type * as d3 from 'd3';
import { LAYER_COLORS, SHIP_COLORS, SHIP_LEGEND, type LayerData, type LayerKey, type ShipKind, type ShipRow } from '../services/layers';
import { THREAT_COLORS, type ThreatLevel } from '../services/world';
import type { Picked } from '../state/LayersContext';
import { PLANE_SCALE, SMALL_SHIP, planeKind, planeModel, shipModel, tracePolys, type Model, type PlaneKind } from './models';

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

function addDot(path: CanvasPath, x: number, y: number, r: number) {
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
// the same sizes, so the clickable area follows the drawn icon. Zoomed out
// below 0.8 (globe smaller than the stage) they stop shrinking.
const iconK = (k: number) => Math.pow(Math.max(0.8, k), 0.4);
const shipSize = (k: number) => Math.min(8, 3 * iconK(k));
const planeSize = (k: number) => Math.min(11, 5.5 * iconK(k));
const BIG_SHIP = 1.3; // military and coast-guard hulls are drawn larger

/**
 * Direction a ship points: true heading when sent, else course over ground
 * while it is moving (≥ 0.5 kn). null = unknown, drawn as a round mark.
 */
export const shipDir = (s: ShipRow): number | null => s[8] ?? (s[3] != null && (s[4] ?? 0) >= 0.5 ? s[3] : null);

// Drawing order: the categories later in SHIP_LEGEND are drawn first, so military is on top.
const SHIP_ORDER: ShipKind[] = [...SHIP_LEGEND].reverse();
const legendKind = (k: ShipKind): ShipKind => (SHIP_LEGEND.includes(k) ? k : 'other');
const PLANE_KINDS: PlaneKind[] = ['large', 'prop', 'fast', 'heli'];

// Dark outline round every icon so it reads on land and sea alike; deck and
// detail shades are drawn over the body colour from 5 px half-length up
// (smaller, they would only blur the silhouette).
const OUTLINE = 'rgba(5,10,20,0.85)';
const OUTLINE_PX = 1.4; // stroked under the fill, so ~0.7 px shows outside the shape
const DECK_SHADE = 'rgba(255,255,255,0.22)';
const DETAIL_SHADE = 'rgba(5,10,20,0.5)';
const ROTOR_FILL = 'rgba(255,214,102,0.16)';
const ROTOR_LINE = 'rgba(255,214,102,0.75)';
const DETAIL_MIN_PX = 5;

// Screen position, angle (NaN = no heading), half-length and category per
// icon, reused from frame to frame (grown when a feed gets longer).
interface Scratch {
  x: Float32Array;
  y: Float32Array;
  a: Float32Array;
  s: Float32Array;
  k: Int8Array;
}
let SCRATCH: Scratch | null = null;
function scratch(n: number): Scratch {
  if (!SCRATCH || SCRATCH.x.length < n) {
    const len = Math.max(n, 1024) * 1.5;
    SCRATCH = { x: new Float32Array(len), y: new Float32Array(len), a: new Float32Array(len), s: new Float32Array(len), k: new Int8Array(len) };
  }
  return SCRATCH;
}

/**
 * Traces one part of `model` for every icon of category `ki` into the canvas
 * path; icons with no heading get a round mark of radius `dot` × size in the
 * body pass. Starts a new path unless `fresh` is false. Returns whether
 * anything was traced.
 */
function tracePass(
  ctx: CanvasRenderingContext2D,
  b: Scratch,
  m: number,
  ki: number,
  model: Model,
  part: 'body' | 'deck' | 'detail',
  dot = 0,
  fresh = true,
): boolean {
  const polys = model[part];
  if (!polys.length) return false;
  if (fresh) ctx.beginPath();
  let any = false;
  for (let i = 0; i < m; i++) {
    if (b.k[i] !== ki) continue;
    if (Number.isNaN(b.a[i])) {
      if (part !== 'body') continue;
      addDot(ctx, b.x[i], b.y[i], b.s[i] * dot);
    } else tracePolys(ctx, polys, b.x[i], b.y[i], b.a[i], b.s[i]);
    any = true;
  }
  return any;
}

export function drawOverlay(
  ctx: CanvasRenderingContext2D,
  v: View,
  on: Record<LayerKey, boolean>,
  data: Partial<LayerData>,
  picked: Picked | null,
  lang: string,
) {
  const p = projector(v);

  // Icons wholly off the canvas are skipped (most of them, zoomed in).
  const cw = ctx.canvas.clientWidth || ctx.canvas.width;
  const ch = ctx.canvas.clientHeight || ctx.canvas.height;
  const M = 24;
  const onCanvas = (pt: [number, number]) => pt[0] > -M && pt[1] > -M && pt[0] < cw + M && pt[1] < ch + M;

  if (on.ships && data.ships) {
    // Thousands of ships: screen position, angle and size go into reused
    // arrays once, then each category is traced into the canvas path and
    // filled and outlined once (a few fills a frame, not one per ship).
    const items = data.ships.items;
    const size = shipSize(v.k);
    const n = items.length;
    const buf = scratch(n);
    let m = 0;
    for (let i = 0; i < n; i++) {
      const sh = items[i];
      const pt = p(sh[2], sh[1]);
      if (!pt || !onCanvas(pt)) continue;
      const kind = legendKind(sh[6]);
      const ki = SHIP_ORDER.indexOf(kind);
      const dir = shipDir(sh);
      buf.x[m] = pt[0];
      buf.y[m] = pt[1];
      buf.a[m] = dir == null ? NaN : screenBearing(p, sh[2], sh[1], pt, dir);
      buf.s[m] = kind === 'military' || kind === 'lawenf' ? size * BIG_SHIP : size;
      buf.k[m] = ki;
      m++;
    }
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineWidth = OUTLINE_PX;
    ctx.strokeStyle = OUTLINE;
    const details = size >= DETAIL_MIN_PX;
    for (let ki = 0; ki < SHIP_ORDER.length; ki++) {
      const kind = SHIP_ORDER[ki];
      const model = details ? shipModel(kind) : SMALL_SHIP;
      if (!tracePass(ctx, buf, m, ki, model, 'body', 0.42)) continue;
      ctx.fillStyle = SHIP_COLORS[kind];
      ctx.stroke(); // under the fill: only the outer half shows, slim hulls keep their colour
      ctx.fill();
      if (!details) continue;
      if (tracePass(ctx, buf, m, ki, model, 'deck')) {
        ctx.fillStyle = DECK_SHADE;
        ctx.fill();
      }
      if (tracePass(ctx, buf, m, ki, model, 'detail')) {
        ctx.fillStyle = DETAIL_SHADE;
        ctx.fill();
      }
    }
    ctx.restore();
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
    const items = data.aircraft.items;
    const size = planeSize(v.k);
    const buf = scratch(items.length);
    let m = 0;
    for (let i = 0; i < items.length; i++) {
      const a = items[i];
      const pt = p(a[2], a[1]);
      if (!pt || !onCanvas(pt)) continue;
      const pk = planeKind(a[7] ?? '');
      buf.x[m] = pt[0];
      buf.y[m] = pt[1];
      // No track reported: a round mark rather than a plane pointing north.
      buf.a[m] = a[3] == null ? NaN : screenBearing(p, a[2], a[1], pt, a[3]);
      buf.s[m] = size * PLANE_SCALE[pk];
      buf.k[m] = PLANE_KINDS.indexOf(pk);
      m++;
    }
    ctx.save();
    ctx.lineJoin = 'round';
    // Helicopter rotor discs first, under every airframe.
    ctx.beginPath();
    let rotors = 0;
    const hi = PLANE_KINDS.indexOf('heli');
    const rotor = planeModel('heli').rotor!;
    for (let i = 0; i < m; i++) {
      if (buf.k[i] !== hi || Number.isNaN(buf.a[i])) continue;
      const ang = buf.a[i];
      const s = buf.s[i];
      addDot(ctx, buf.x[i] - Math.sin(ang) * rotor[0] * s, buf.y[i] + Math.cos(ang) * rotor[0] * s, rotor[1] * s);
      rotors++;
    }
    if (rotors) {
      ctx.fillStyle = ROTOR_FILL;
      ctx.fill();
      ctx.lineWidth = 0.6;
      ctx.strokeStyle = ROTOR_LINE;
      ctx.stroke();
    }
    // Every airframe is the same colour: one fill and one outline for all.
    ctx.beginPath();
    let any = false;
    for (let ki = 0; ki < PLANE_KINDS.length; ki++) any = tracePass(ctx, buf, m, ki, planeModel(PLANE_KINDS[ki]), 'body', 0.32, false) || any;
    if (any) {
      ctx.fillStyle = LAYER_COLORS.aircraft;
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = OUTLINE_PX;
      ctx.stroke();
      ctx.fill();
      if (size >= DETAIL_MIN_PX) {
        ctx.beginPath();
        let d = false;
        for (let ki = 0; ki < PLANE_KINDS.length; ki++) d = tracePass(ctx, buf, m, ki, planeModel(PLANE_KINDS[ki]), 'detail', 0, false) || d;
        if (d) {
          ctx.fillStyle = DETAIL_SHADE;
          ctx.fill();
        }
      }
    }
    ctx.restore();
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
