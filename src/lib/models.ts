// Top-down ship and aircraft models for the live layers (overlay.ts) and their
// legend (LayersPanel). Each model is a few polygons in unit coordinates: bow /
// nose at (0, -1), stern / tail near (0, 1), x to starboard, y down the screen.
//  - body: filled in the category colour and outlined in a dark line, so the
//    icon reads on both the land and the sea colours;
//  - deck: a light shade over the body (container stacks);
//  - detail: a dark shade over the body (bridge, superstructure, gun, canopy).
// The polygons are flattened once into Float32Arrays; drawing transforms them
// straight into the canvas path, with no allocation per ship or per frame.
import type { ShipKind } from '../services/layers';

type Pt = [number, number];
type Poly = Pt[];

export interface ModelDef {
  body: Poly[];
  deck?: Poly[];
  detail?: Poly[];
  /** Rotor disc (helicopters): centre y and radius, unit coordinates. */
  rotor?: [number, number];
}

export interface Model {
  def: ModelDef;
  body: Float32Array[];
  deck: Float32Array[];
  detail: Float32Array[];
  rotor: [number, number] | null;
}

/** Closes a starboard half-outline (nose to tail, on or right of x = 0) with its mirror image. */
function sym(half: Poly): Poly {
  const out: Poly = [...half];
  for (let i = half.length - 1; i >= 0; i--) {
    const [x, y] = half[i];
    if (x !== 0) out.push([-x, y]);
  }
  return out;
}

/** Axis-aligned box from x0..x1, y0..y1. */
const box = (x0: number, y0: number, x1: number, y1: number): Poly => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];
/** Box centred on the keel line. */
const cbox = (hw: number, y0: number, y1: number): Poly => box(-hw, y0, hw, y1);

const flat = (p: Poly) => Float32Array.from(p.flat());
function build(def: ModelDef): Model {
  return {
    def,
    body: def.body.map(flat),
    deck: (def.deck ?? []).map(flat),
    detail: (def.detail ?? []).map(flat),
    rotor: def.rotor ?? null,
  };
}

// ---- Ships ------------------------------------------------------------------

// Warship: long, narrow hull (length / beam ~5) with a fine bow and a transom
// stern; forward gun, stepped superstructure with a mast, helideck aft.
const WARSHIP: ModelDef = {
  body: [
    sym([
      [0, -1],
      [0.07, -0.84],
      [0.15, -0.6],
      [0.2, -0.3],
      [0.22, 0],
      [0.22, 0.74],
      [0.2, 0.93],
      [0.17, 1],
    ]),
  ],
  detail: [
    cbox(0.06, -0.6, -0.48), // gun mount
    cbox(0.016, -0.78, -0.6), // barrel
    sym([
      [0, -0.36],
      [0.12, -0.33],
      [0.15, -0.12],
      [0.15, 0.4],
    ]), // superstructure
    cbox(0.09, 0.42, 0.5), // funnel / hangar
  ],
};

// Patrol / coast-guard cutter: same lines, bridge further forward, no gun.
const CUTTER: ModelDef = {
  body: WARSHIP.body,
  detail: [
    sym([
      [0, -0.46],
      [0.13, -0.42],
      [0.16, -0.22],
      [0.16, 0.22],
    ]),
    cbox(0.08, 0.26, 0.4),
  ],
};

// Tanker: full-bodied hull (length / beam ~3.4), blunt bow, accommodation
// block aft, pipe rack on the centre line with a manifold across midships.
const TANKER: ModelDef = {
  body: [
    sym([
      [0, -1],
      [0.14, -0.95],
      [0.25, -0.84],
      [0.3, -0.66],
      [0.3, 0.88],
      [0.27, 1],
    ]),
  ],
  detail: [cbox(0.25, 0.6, 0.86), cbox(0.03, -0.8, 0.6), cbox(0.24, -0.06, 0.02)],
};

// Container ship: container bays (light) along the deck, bridge block aft.
const CONTAINER: ModelDef = {
  body: [
    sym([
      [0, -1],
      [0.12, -0.9],
      [0.24, -0.74],
      [0.28, -0.55],
      [0.28, 0.9],
      [0.25, 1],
    ]),
  ],
  deck: [-0.66, -0.43, -0.2, 0.03, 0.26].map((y) => cbox(0.21, y, y + 0.19)),
  detail: [cbox(0.26, 0.5, 0.68), cbox(0.15, 0.78, 0.9)],
};

// Anything else (passenger, fishing, unknown): plain hull, superstructure midships.
const GENERIC: ModelDef = {
  body: [
    sym([
      [0, -1],
      [0.16, -0.8],
      [0.25, -0.5],
      [0.26, 0.8],
      [0.22, 1],
    ]),
  ],
  detail: [
    sym([
      [0, -0.2],
      [0.14, -0.16],
      [0.16, 0.0],
      [0.16, 0.46],
    ]),
  ],
};

export const SHIP_MODEL_DEFS: Record<ShipKind, ModelDef> = {
  military: WARSHIP,
  lawenf: CUTTER,
  tanker: TANKER,
  cargo: CONTAINER,
  passenger: GENERIC,
  fishing: GENERIC,
  other: GENERIC,
};
const SHIP_MODELS = Object.fromEntries(Object.entries(SHIP_MODEL_DEFS).map(([k, d]) => [k, build(d)])) as Record<ShipKind, Model>;
export const shipModel = (k: ShipKind): Model => SHIP_MODELS[k] ?? SHIP_MODELS.other;
/**
 * Below a few pixels the true proportions shrink a warship to a line: every
 * category then uses this fuller pointed hull and is told apart by colour.
 */
export const SMALL_SHIP: Model = build({
  body: [
    sym([
      [0, -1],
      [0.2, -0.62],
      [0.32, -0.22],
      [0.32, 0.86],
      [0.28, 1],
    ]),
  ],
});

// ---- Aircraft -----------------------------------------------------------------

export type PlaneKind = 'large' | 'fast' | 'prop' | 'heli';

// Airliner / jet transport / tanker: swept, high-aspect wings with two engine
// pods, long fuselage, swept tailplane.
const JET: ModelDef = {
  body: [
    sym([
      [0, -1],
      [0.05, -0.96],
      [0.08, -0.87],
      [0.09, -0.72],
      [0.09, -0.24],
      [0.96, 0.22],
      [0.97, 0.3],
      [0.09, 0.12],
      [0.075, 0.64],
      [0.37, 0.86],
      [0.37, 0.94],
      [0.05, 0.88],
      [0, 0.97],
    ]),
    box(0.33, -0.12, 0.43, 0.12),
    box(-0.43, -0.12, -0.33, 0.12),
  ],
};

// Fighter / jet trainer: pointed nose, trapezoidal wings set well aft with
// leading-edge extensions, all-moving tailplanes, dark canopy.
const FAST: ModelDef = {
  body: [
    sym([
      [0, -1],
      [0.05, -0.84],
      [0.09, -0.56],
      [0.12, -0.3],
      [0.2, -0.06],
      [0.74, 0.3],
      [0.74, 0.42],
      [0.15, 0.46],
      [0.15, 0.6],
      [0.46, 0.78],
      [0.46, 0.9],
      [0.12, 0.88],
      [0.08, 1],
    ]),
  ],
  detail: [
    sym([
      [0, -0.76],
      [0.04, -0.66],
      [0.045, -0.46],
      [0.02, -0.4],
    ]),
  ],
};

// Turboprop / piston (C-130, A400M, King Air, trainers, MQ-9): straight wing
// with engine nacelles forward of it, straight tailplane.
const PROP: ModelDef = {
  body: [
    sym([
      [0, -1],
      [0.07, -0.93],
      [0.1, -0.76],
      [0.1, -0.3],
      [0.98, -0.24],
      [0.98, -0.1],
      [0.1, -0.04],
      [0.075, 0.7],
      [0.38, 0.74],
      [0.38, 0.86],
      [0.05, 0.88],
      [0, 0.94],
    ]),
    box(0.33, -0.46, 0.43, -0.02),
    box(-0.43, -0.46, -0.33, -0.02),
  ],
};

// Helicopter: rounded cabin, thin tail boom, tail rotor, main rotor disc.
const HELI: ModelDef = {
  body: [
    sym([
      [0, -0.66],
      [0.09, -0.62],
      [0.16, -0.48],
      [0.18, -0.16],
      [0.13, 0.12],
      [0.045, 0.24],
      [0.035, 0.8],
      [0.2, 0.8],
      [0.2, 0.88],
      [0.035, 0.88],
      [0.03, 0.96],
    ]),
  ],
  detail: [cbox(0.72, -0.25, -0.19), cbox(0.03, -0.94, 0.5)], // rotor blades
  rotor: [-0.22, 0.72],
};

export const PLANE_MODEL_DEFS: Record<PlaneKind, ModelDef> = { large: JET, fast: FAST, prop: PROP, heli: HELI };
const PLANE_MODELS = Object.fromEntries(Object.entries(PLANE_MODEL_DEFS).map(([k, d]) => [k, build(d)])) as Record<PlaneKind, Model>;
export const planeModel = (k: PlaneKind): Model => PLANE_MODELS[k];
/** Icon scale per aircraft shape, relative to the aircraft icon size. */
export const PLANE_SCALE: Record<PlaneKind, number> = { large: 1, prop: 0.92, fast: 0.85, heli: 0.85 };

// ICAO type designators (as sent by adsb.fi / adsb.lol). Anything not matched
// (airliners, tankers, jet transports, business jets, unknown) is a large jet.
const HELI_RE =
  /^(H\d|UH1|AH1|EC\d|EH10|NH90|A1[0-9]9|AS\d|MI\d|KA\d|S61|S64|S70|S76|S92|B06|B47|B4\d\d|B21\d|B22\d|B230|R22|R44|R66|BK17|LYNX|PUMA|TIGR|SUPU|GAZL|ALO\d|ALH|LAMA|MD5\d|EXPL|EN48|H1\d\d|H2\d\d|CH4)/;
const FAST_RE =
  /^(F(14|15|16|18|22|35|117)|F4$|F5$|EUFI|RFAL|TOR$|JAS3|MIR[24F]|M2KC|MG2[39]|MG31|SU(2[4-7]|3[0-5]|57)|J(8|10|11|15|16|20|31)$|JF17|A10$|HAR$|AV8|HAWK|M346|M339|T38|T45|T50|T7$|L39|L159|AJET|YK13|KFIR)/;
const PROP_RE =
  /^(C130|C30J|L100|A400|C295|C27J|CN35|C160|AN(12|2[2-8]|3[0-2]|70)|B350|BE(20|30|9L|10|33|35|36|58)|K350|PC(6|7|9|12|21)$|G1(15|20)|G12T|TUCA|T6$|TEX2|F260|P180|L410|M28|AN28|D228|DH8|DHC[2-7]|AT[4-7]|SF34|SW[34]|E2$|E2[CD]|P3$|P3C|C2$|V22|Q[1-9]$|MQ\d|HRON|HERM|TB2|DA[24]\d|SR2\d|C1[5-8]\d|C20[6-8]|C210|TBM|KODI|PA\d|GA[6-8]|B190|E110|E121|Y12|BN2|C212|S340|DO2|MU2|Z4[23]|EPIC|M600)/;
const kindCache = new Map<string, PlaneKind>();
export function planeKind(type: string): PlaneKind {
  let k = kindCache.get(type);
  if (!k) {
    const t = type.toUpperCase();
    k = HELI_RE.test(t) ? 'heli' : FAST_RE.test(t) ? 'fast' : PROP_RE.test(t) ? 'prop' : 'large';
    kindCache.set(type, k);
  }
  return k;
}

// ---- Drawing --------------------------------------------------------------------

/**
 * Appends polygons to the current canvas path: unit coordinates scaled by
 * `size` (half-length, px), turned `ang` radians clockwise, centred at x, y.
 */
export function tracePolys(ctx: CanvasPath, polys: Float32Array[], x: number, y: number, ang: number, size: number): void {
  const c = Math.cos(ang) * size;
  const s = Math.sin(ang) * size;
  for (let p = 0; p < polys.length; p++) {
    const f = polys[p];
    ctx.moveTo(x + f[0] * c - f[1] * s, y + f[0] * s + f[1] * c);
    for (let i = 2; i < f.length; i += 2) ctx.lineTo(x + f[i] * c - f[i + 1] * s, y + f[i] * s + f[i + 1] * c);
    ctx.closePath();
  }
}

/**
 * SVG path data for a polygon list in a w × h box: pointing up, or pointing
 * right when `right` (ships, so a 20 px legend icon shows the whole hull).
 */
export function polysToSvg(polys: Poly[], w: number, h: number, right = false): string {
  const sc = (Math.min(w, h) / 2) * 0.86 * (right ? w / h : 1);
  const pt = (x: number, y: number) => (right ? [w / 2 - y * sc, h / 2 + x * sc] : [w / 2 + x * sc, h / 2 + y * sc]);
  return polys
    .map(
      (p) =>
        p
          .map(([x, y], i) => {
            const [sx, sy] = pt(x, y);
            return `${i ? 'L' : 'M'}${sx.toFixed(2)} ${sy.toFixed(2)}`;
          })
          .join('') + 'Z',
    )
    .join('');
}
