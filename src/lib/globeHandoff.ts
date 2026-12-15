// Carries the intro globe's live rotation over to the dashboard globe so the
// two line up exactly at the handoff (no rotation jump / flash).
export const globeHandoff: { rotation: [number, number] | null } = { rotation: null };

/** localStorage key: '1' while the news rail is minimised (the globe is then centred in the window). */
export const LS_RAIL_MIN = 'wmRailMin';

/** Furthest the dashboard globe zooms out (1 = the globe fills the stage's height). */
export const GLOBE_MIN_K = 0.5;
/** Room kept between the globe's top edge and the chrome above it. */
const FIT_MARGIN = 10;

/**
 * Starting (and "reset") zoom of the dashboard globe: 1, or less when at 1 the
 * top of the globe (radius baseR, centred in a stage of height h) would sit
 * under `chromePx` of top bar and Breaking strip, so the whole globe shows
 * with background above it. The intro's hand-off uses it too.
 */
export function globeFitK(h: number, baseR: number, chromePx: number): number {
  if (baseR <= 0) return 1;
  return Math.max(GLOBE_MIN_K, Math.min(1, (h / 2 - chromePx - FIT_MARGIN) / baseR));
}
