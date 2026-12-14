// Draws live layers (flights, military aircraft, ships, chokepoints, cyber) on
// a canvas over the SVG globe, using the globe's orthographic projection.
// Points on the far side of the globe are skipped.
import type * as d3 from 'd3';
import { LAYER_COLORS, SHIP_COLORS, type LayerData, type LayerKey } from '../services/layers';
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

function plane(ctx: CanvasRenderingContext2D, x: number, y: number, deg: number | null, s: number) {
  // No heading reported: a plain dot rather than an icon pointing north.
  if (deg == null) {
    ctx.beginPath();
    ctx.arc(x, y, Math.max(1.5, s * 0.35), 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(deg * RAD);
  ctx.beginPath();
  ctx.moveTo(0, -s);
  ctx.lineTo(s * 0.75, s * 0.8);
  ctx.lineTo(0, s * 0.35);
  ctx.lineTo(-s * 0.75, s * 0.8);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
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
  const zoomed = v.k >= 2;

  if (on.flights && data.flights) {
    ctx.fillStyle = LAYER_COLORS.flights;
    ctx.globalAlpha = 0.5;
    const s = zoomed ? 2 : 1.3;
    for (const f of data.flights.items) {
      const pt = p(f[1], f[0]);
      if (pt) ctx.fillRect(pt[0] - s / 2, pt[1] - s / 2, s, s);
    }
    ctx.globalAlpha = 1;
  }

  if (on.ships && data.ships) {
    const s = zoomed ? 3 : 2;
    for (const sh of data.ships.items) {
      const pt = p(sh[2], sh[1]);
      if (!pt) continue;
      ctx.fillStyle = SHIP_COLORS[sh[6]] ?? SHIP_COLORS.other;
      ctx.fillRect(pt[0] - s / 2, pt[1] - s / 2, s, s);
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
    ctx.fillStyle = LAYER_COLORS.aircraft;
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    const s = zoomed ? 6 : 4.5;
    for (const a of data.aircraft.items) {
      const pt = p(a[2], a[1]);
      if (pt) plane(ctx, pt[0], pt[1], a[3], s);
    }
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
// aircraft or ship. Flights have no hex in the feed, so they fall back to
// callsign, then position (a moved uncalled flight then reads as lost contact).
const ID: { [K in LayerKey]: (it: LayerData[K]['items'][number]) => string } = {
  aircraft: (a) => a[0],
  flights: (f) => f[4]?.trim() || `${f[0]},${f[1]}`,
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
    case 'flights': {
      const f = findPicked(picked, data);
      return f ? [f[1], f[0]] : null;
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
  if (on.aircraft && (i = near(data.aircraft?.items, (a) => [a[2], a[1]], 9)) >= 0) return pickOf('aircraft', data.aircraft!.items[i]);
  if (on.ships && (i = near(data.ships?.items, (s) => [s[2], s[1]], 7)) >= 0) return pickOf('ships', data.ships!.items[i]);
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
  if (on.flights && (i = near(data.flights?.items, (f) => [f[1], f[0]], 5)) >= 0) return pickOf('flights', data.flights!.items[i]);
  return null;
}
