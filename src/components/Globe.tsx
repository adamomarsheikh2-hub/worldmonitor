import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import * as d3 from 'd3';
import { useApp } from '../state/AppContext';
import { useWorld } from '../state/WorldContext';
import { GLOBE_THEME, NEUTRAL_TINT } from '../lib/scoring';
import { globeConstraint, matchCountry } from '../lib/filters';
import { globeHandoff } from '../lib/globeHandoff';
import { loadWorldFeatures, worldFeatures } from '../lib/worldAtlas';
import { THREAT_COLORS, type ThreatLevel } from '../services/world';
import type { ThemeName } from '../types';
import { useLang, type StringKey } from '../i18n';
import { useMarkets } from '../state/MarketsContext';
import { changeColor, fmtPct } from '../services/markets';
import { useLayers } from '../state/LayersContext';
import { drawOverlay, hitTest } from '../lib/overlay';
import { overlayLabel } from './LayerDetail';

interface CountryFeature {
  type: 'Feature';
  id?: string;
  properties: { name: string };
  geometry: unknown;
}

const MIN_K = 1;
const MAX_K = 16;
/** Zoom range over which the glass panels go from see-through to solid. */
const SOLID_FROM = 1.3;
/** Furthest the globe zooms in when focusing a (small) country. */
const FOCUS_MAX_K = 5;
const SOLID_TO = 2.6;

// Momentum after a fling (all speeds in degrees per second at zoom 1; divided by zoom).
/** Velocity is averaged over the moves in this last stretch of the drag. */
const FLING_WINDOW_MS = 100;
/** No coast when the pointer rested this long before release. */
const FLING_REST_MS = 50;
/** Slowest fling that coasts, and the speed at which a coast ends. */
const FLING_MIN = 12;
const COAST_STOP = 2;
/** Fastest a coast may start. */
const FLING_MAX = 480;
/** Coast speed halves every this many seconds (frame-rate independent). */
const COAST_HALF_LIFE = 0.3;
/** Idle auto-spin, degrees of longitude per second. */
const SPIN_DEG_PER_S = 2.7;
const reducedMotion = () => {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
};

// d3 selections are loosely typed here to keep the port readable.
/* eslint-disable @typescript-eslint/no-explicit-any */
interface GlobeInstance {
  svg: any;
  proj: d3.GeoProjection;
  path: d3.GeoPath;
  sphere: any;
  grat: any;
  cg: any;
  lg: any;
  oStops: any[];
  rotation: [number, number];
  baseR: number;
  k: number;
  zoom: d3.ZoomBehavior<SVGSVGElement, unknown>;
  timer: d3.Timer | null;
  dragging: boolean;
  dragged: boolean;
  hover: string | null;
  lastInteract: number;
  fly: d3.Timer | null;
  /** Coasting velocity after a fling, [lon, lat] degrees per second; null when not coasting. */
  coast: [number, number] | null;
  /** Recent drag moves (performance.now() time and rotation change) for the fling velocity. */
  moves: { t: number; lon: number; lat: number }[];
  /** A press that only stopped a coast must not also click a country (or a layer point). */
  noClickUntil: number;
  render: () => void;
}

export function Globe() {
  const { theme, query, region, filters, selectCountry, openPanel, panelIso3, mode } = useApp();
  const markets = useMarkets();
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const marketsRef = useRef(markets);
  marketsRef.current = markets;
  const { threat, atlas, byIso3 } = useWorld();
  const { t, cname, lang } = useLang();
  const tRef = useRef(t);
  tRef.current = t;
  const cnameRef = useRef(cname);
  const layers = useLayers();
  const layersRef = useRef(layers);
  layersRef.current = layers;
  const langRef = useRef(lang);
  langRef.current = lang;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ltipRef = useRef<HTMLDivElement>(null);
  // Draws the live layers onto the canvas over the globe (called on every globe render).
  const drawLayers = () => {
    const g = inst.current;
    const cv = canvasRef.current;
    if (!g || !cv) return;
    const dpr = window.devicePixelRatio || 1;
    const w = cv.clientWidth;
    const h = cv.clientHeight;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
    }
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const L = layersRef.current;
    if (!Object.values(L.on).some(Boolean)) return;
    drawOverlay(ctx, { proj: g.proj, rotation: g.rotation, k: g.k }, L.on, L.data, L.picked, langRef.current);
  };
  const drawLayersRef = useRef(drawLayers);
  drawLayersRef.current = drawLayers;
  cnameRef.current = cname;

  const threatRef = useRef(threat);
  threatRef.current = threat;
  const atlasRef = useRef(atlas);
  atlasRef.current = atlas;
  const byIsoRef = useRef(byIso3);
  byIsoRef.current = byIso3;
  const panelRef = useRef(panelIso3);
  panelRef.current = panelIso3;

  const isoOf = (d: CountryFeature): string | undefined =>
    (d.id && atlasRef.current[d.id]) || atlasRef.current[d.properties.name];

  const paint = (d: CountryFeature, th: ThemeName): string => {
    const iso = isoOf(d);
    if (modeRef.current === 'markets') {
      const m = iso ? marketsRef.current.countries[iso] : undefined;
      if (m && !m.stale) return changeColor(m.changePct);
      return th === 'navy' ? '#26324a' : '#c9c4b8';
    }
    const t = iso ? threatRef.current[iso] : undefined;
    if (t) return THREAT_COLORS[t.level as ThreatLevel];
    return th === 'navy' ? '#2a3a57' : NEUTRAL_TINT;
  };

  const hostRef = useRef<HTMLDivElement>(null);
  const loadRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const tipDotRef = useRef<HTMLSpanElement>(null);
  const tipNameRef = useRef<HTMLSpanElement>(null);
  const tipSubRef = useRef<HTMLDivElement>(null);

  const inst = useRef<GlobeInstance | null>(null);
  // Set once the SVG globe exists, so effects that need it re-run after a late build.
  const [ready, setReady] = useState(false);
  const [atlasFailed, setAtlasFailed] = useState(false);
  const retryAtlasRef = useRef<(() => void) | null>(null);

  // Latest state, readable from long-lived D3 callbacks without re-init.
  const themeRef = useRef<ThemeName>(theme);
  const filterRef = useRef({ query, region, filters });
  const selectRef = useRef(selectCountry);
  const openPanelRef = useRef(openPanel);
  themeRef.current = theme;
  filterRef.current = { query, region, filters };
  selectRef.current = selectCountry;
  openPanelRef.current = openPanel;

  const applyOpacity = (g: GlobeInstance, fs: { query: string; region: string; filters: Record<string, boolean> }) => {
    const active = globeConstraint(fs);
    g.cg
      .selectAll('path')
      .attr('opacity', (d: CountryFeature) =>
        !active
          ? 1
          : (() => {
              const iso = isoOf(d);
              const meta = iso ? byIsoRef.current[iso] : undefined;
              return matchCountry(meta?.name ?? d.properties.name, meta?.region, fs) ? 1 : 0.22;
            })(),
      );
  };

  const applySelection = (g: GlobeInstance) => {
    const gt = GLOBE_THEME[themeRef.current];
    g.cg
      .selectAll('path')
      .attr('stroke', (d: CountryFeature) => (isoOf(d) === panelRef.current ? 'rgba(255,255,255,0.9)' : gt.stroke))
      .attr('stroke-width', (d: CountryFeature) => (isoOf(d) === panelRef.current ? 1.2 : 0.5))
      .classed('sel', (d: CountryFeature) => isoOf(d) === panelRef.current);
    g.cg.selectAll('path.sel').raise();
    // Focus mode: everything but the selected country fades back (CSS).
    g.svg.classed('focus', !!panelRef.current);
  };

  // --- init once (synchronous when the atlas is already preloaded → no flash) ---
  useLayoutEffect(() => {
    let cancelled = false;
    const host = hostRef.current;
    if (!host) return;

    const gt0 = GLOBE_THEME[themeRef.current];

    // Glass panels turn solid as the globe is zoomed in (the map behind them is
    // then one flat country colour that shows straight through), and back to
    // glass on the way out: 0 up to SOLID_FROM, 1 from SOLID_TO, eased between.
    let lastSolid = -1;
    const setSolidity = (k: number) => {
      const x = Math.max(0, Math.min(1, (k - SOLID_FROM) / (SOLID_TO - SOLID_FROM)));
      const v = Math.round(x * x * (3 - 2 * x) * 100) / 100;
      if (v === lastSolid) return;
      lastSolid = v;
      (host.closest('.app') as HTMLElement | null)?.style.setProperty('--solid', String(v));
    };

    const renderGlobe = () => {
      const g = inst.current;
      if (!g) return;
      setSolidity(g.k);
      g.proj.rotate([g.rotation[0], g.rotation[1], 0]);
      g.sphere.attr('d', g.path as any);
      g.grat.attr('d', g.path as any);
      g.cg.selectAll('path').attr('d', g.path as any);
      renderLabels(g);
      drawLayersRef.current();
    };

    // Country names appear once zoomed in, only where they fit.
    const renderLabels = (g: GlobeInstance) => {
      if (g.k < 1.7) {
        g.lg.attr('display', 'none');
        return;
      }
      g.lg.attr('display', null);
      const center: [number, number] = [-g.rotation[0], -g.rotation[1]];
      const minArea = 1400 / Math.min(g.k, 6);
      g.lg.selectAll('text').each(function (this: SVGTextElement, d: any) {
        const el = d3.select(this);
        const c = d.__centroid as [number, number];
        if (d3.geoDistance(c, center) > 1.35) {
          el.attr('display', 'none');
          return;
        }
        const area = g.path.area(d);
        if (area < minArea) {
          el.attr('display', 'none');
          return;
        }
        const p = g.proj(c);
        if (!p) {
          el.attr('display', 'none');
          return;
        }
        el.attr('display', null).attr('x', p[0]).attr('y', p[1]);
      });
    };

    const layout = () => {
      const g = inst.current;
      if (!g || !host) return;
      const w = host.clientWidth;
      const h = host.clientHeight;
      g.svg.attr('width', w).attr('height', h);
      g.baseR = Math.min(w, h) / 2 - 26;
      g.proj.scale(g.baseR * g.k).translate([w / 2, h / 2]);
      renderGlobe();
    };

    const onResize = () => layout();

    const enter = (d: CountryFeature) => {
      const g = inst.current;
      const iso = isoOf(d);
      const name = cnameRef.current(iso ? byIsoRef.current[iso] : undefined, d.properties.name);
      if (g) g.hover = name;
      const t = iso ? threatRef.current[iso] : undefined;
      const mk = iso && modeRef.current === 'markets' ? marketsRef.current.countries[iso] : undefined;
      if (tipRef.current) tipRef.current.classList.add('show');
      if (tipDotRef.current)
        tipDotRef.current.style.background =
          modeRef.current === 'markets' ? changeColor(mk?.changePct) : t ? THREAT_COLORS[t.level as ThreatLevel] : NEUTRAL_TINT;
      if (tipNameRef.current) tipNameRef.current.textContent = name;
      if (tipSubRef.current) {
        const tr = tRef.current;
        tipSubRef.current.textContent = modeRef.current === 'markets'
          ? mk
            ? `${mk.name} ${fmtPct(mk.changePct)} · ${tr('globe.open')}`
            : `${tr('mk.noIndex')} · ${tr('globe.open')}`
          : t
          ? `${tr('globe.threat')} ${t.score} · ${tr(`lvl.${t.level}` as StringKey)} · ${tr('globe.open')}`
          : tr('globe.open');
      }
    };

    const leave = () => {
      const g = inst.current;
      if (g) g.hover = null;
      if (tipRef.current) tipRef.current.classList.remove('show');
    };

    const build = (features: CountryFeature[]) => {
      if (cancelled || !host) return;
      const w = host.clientWidth;
      const h = host.clientHeight;
      const svg = d3.select(host).append('svg').attr('width', w).attr('height', h);

      const defs = svg.append('defs');
      const og = defs
        .append('radialGradient')
        .attr('id', 'ocean')
        .attr('cx', '38%')
        .attr('cy', '32%')
        .attr('r', '72%');
      const oStops = [
        og.append('stop').attr('offset', '0%').attr('stop-color', gt0.ocean[0]),
        og.append('stop').attr('offset', '60%').attr('stop-color', gt0.ocean[1]),
        og.append('stop').attr('offset', '100%').attr('stop-color', gt0.ocean[2]),
      ];

      const g = svg.append('g');
      const proj = d3.geoOrthographic().clipAngle(90);
      const path = d3.geoPath(proj);
      const sphere = g
        .append('path')
        .datum({ type: 'Sphere' } as any)
        .attr('fill', 'url(#ocean)')
        .attr('stroke', gt0.sphere)
        .attr('stroke-width', 1);
      const grat = g
        .append('path')
        .datum(d3.geoGraticule10() as any)
        .attr('fill', 'none')
        .attr('stroke', gt0.grat)
        .attr('stroke-width', 0.6);
      const cg = g.append('g');
      const lg = g.append('g').attr('class', 'glabels').attr('pointer-events', 'none');

      for (const f of features as any[]) f.__centroid = d3.geoCentroid(f);

      cg.selectAll('path')
        .data(features as any[])
        .join('path')
        .attr('class', 'country prof')
        .attr('fill', (d: any) => paint(d, themeRef.current))
        .attr('stroke', gt0.stroke)
        .attr('stroke-width', 0.5)
        .on('mouseenter', (_ev: any, d: any) => enter(d))
        .on('mouseleave', () => leave())
        .on('click', (_ev: any, d: any) => {
          if (inst.current?.dragged || (inst.current && Date.now() < inst.current.noClickUntil)) return;
          const iso = isoOf(d);
          if (iso) openPanelRef.current(iso);
          else selectRef.current(d.properties.name);
        });

      lg.selectAll('text')
        .data(features as any[])
        .join('text')
        .attr('class', 'glabel')
        .attr('text-anchor', 'middle')
        .attr('dy', '0.35em')
        .text((d: any) => {
          const iso = (d.id && atlasRef.current[d.id]) || atlasRef.current[d.properties.name];
          return cnameRef.current(iso ? byIsoRef.current[iso] : undefined, d.properties.name).toUpperCase();
        });

      svg.on('mousemove', (ev: MouseEvent) => {
        const tip = tipRef.current;
        if (tip) {
          const [x, y] = d3.pointer(ev, host);
          tip.style.left = `${x}px`;
          tip.style.top = `${y}px`;
        }
      });

      // Continue from the intro globe's rotation so the handoff is seamless.
      const startRotation: [number, number] = globeHandoff.rotation
        ? [globeHandoff.rotation[0], globeHandoff.rotation[1]]
        : [-46, -16];

      // One d3.zoom drives everything: wheel / pinch change the scale, a drag
      // (mouse or one finger) rotates the globe. Translation is ignored.
      let prev = d3.zoomIdentity;
      const zoom = d3
        .zoom<SVGSVGElement, unknown>()
        .scaleExtent([MIN_K, MAX_K])
        .on('start', (ev: d3.D3ZoomEvent<SVGSVGElement, unknown>) => {
          const gi = inst.current;
          if (!gi) return;
          // Programmatic zooms (focusing a country) have no source event and
          // must not cancel the rotation that runs alongside them.
          if (!ev.sourceEvent) return;
          // Any press, wheel or pinch stops a coast; a press that stopped one is
          // not also a click on whatever country is under the pointer.
          if (gi.coast && ev.sourceEvent.type !== 'wheel') gi.noClickUntil = Number.POSITIVE_INFINITY;
          gi.coast = null;
          gi.moves = [];
          gi.dragging = true;
          gi.dragged = false;
          // Clear it too: the auto-spin waits while gi.fly is set, so a stopped
          // but remembered flight would stop the spin for good.
          gi.fly?.stop();
          gi.fly = null;
          gi.lastInteract = Date.now();
        })
        .on('zoom', (ev: d3.D3ZoomEvent<SVGSVGElement, unknown>) => {
          const gi = inst.current;
          if (!gi) return;
          const t = ev.transform;
          const se = ev.sourceEvent as Event | null;
          const moving = !!se && /move/.test(se.type) && t.k === prev.k;
          if (moving) {
            const dx = t.x - prev.x;
            const dy = t.y - prev.y;
            if (Math.abs(dx) + Math.abs(dy) > 2) gi.dragged = true;
            const s = 90 / (gi.baseR * gi.k);
            gi.rotation = [gi.rotation[0] + dx * s, Math.max(-85, Math.min(85, gi.rotation[1] - dy * s))];
            const now = performance.now();
            gi.moves.push({ t: now, lon: dx * s, lat: -dy * s });
            while (gi.moves.length > 2 && now - gi.moves[0].t > FLING_WINDOW_MS * 2) gi.moves.shift();
          }
          gi.k = t.k;
          prev = t;
          gi.proj.scale(gi.baseR * gi.k);
          gi.lastInteract = Date.now();
          renderGlobe();
        })
        .on('end', () => {
          const gi = inst.current;
          if (!gi) return;
          gi.dragging = false;
          gi.lastInteract = Date.now();
          // The click (if any) follows this mouseup / touchend right away.
          if (gi.noClickUntil === Number.POSITIVE_INFINITY) gi.noClickUntil = Date.now() + 400;
          gi.coast = flingVelocity(gi);
          gi.moves = [];
          setTimeout(() => {
            if (inst.current) inst.current.dragged = false;
          }, 60);
        });

      // Average drag velocity over the last FLING_WINDOW_MS (by time, not by
      // event count), or null when the release should not coast.
      const flingVelocity = (gi: GlobeInstance): [number, number] | null => {
        if (reducedMotion() || !gi.dragged) return null;
        const now = performance.now();
        const ms = gi.moves;
        if (ms.length < 2 || now - ms[ms.length - 1].t > FLING_REST_MS) return null;
        const from = now - FLING_WINDOW_MS;
        let i = ms.length - 1;
        while (i > 0 && ms[i - 1].t >= from) i--;
        // Each move's change happened since the move before it (a gap after a
        // pause counts as at most 50 ms, so a flick from rest isn't diluted).
        const t0 = i > 0 ? Math.max(ms[i - 1].t, ms[i].t - 50) : ms[0].t - 16;
        const span = Math.max(16, ms[ms.length - 1].t - t0) / 1000;
        let lon = 0;
        let lat = 0;
        for (let j = i; j < ms.length; j++) {
          lon += ms[j].lon;
          lat += ms[j].lat;
        }
        let v: [number, number] = [lon / span, lat / span];
        const speed = Math.hypot(v[0], v[1]);
        if (speed < FLING_MIN / gi.k) return null;
        const max = FLING_MAX / gi.k;
        if (speed > max) v = [(v[0] * max) / speed, (v[1] * max) / speed];
        return v;
      };

      inst.current = {
        svg,
        proj,
        path,
        sphere,
        grat,
        cg,
        lg,
        oStops,
        rotation: startRotation,
        baseR: 200,
        k: 1,
        zoom,
        timer: null,
        dragging: false,
        dragged: false,
        hover: null,
        lastInteract: 0,
        fly: null,
        coast: null,
        moves: [],
        noClickUntil: 0,
        render: renderGlobe,
      };

      layout();
      if (loadRef.current) loadRef.current.style.display = 'none';
      setReady(true);

      svg
        .call(zoom as any)
        .on('dblclick.zoom', null)
        .style('cursor', 'grab')
        .style('touch-action', 'none')
        .on('mousedown.cur', () => svg.style('cursor', 'grabbing'))
        .on('mouseup.cur', () => svg.style('cursor', 'grab'));

      // Coasting after a fling, then a gentle auto-spin when idle and zoomed out.
      // Both advance by elapsed time, so 60 Hz and 144 Hz screens move alike.
      let lastTick = performance.now();
      const timer = d3.timer(() => {
        const now = performance.now();
        // Capped so a background tab or a long frame doesn't jump the globe.
        const dt = Math.min(0.1, (now - lastTick) / 1000);
        lastTick = now;
        const g2 = inst.current;
        if (!g2) return;
        if (g2.coast) {
          if (g2.dragging || g2.fly) {
            g2.coast = null;
            return;
          }
          const v = g2.coast;
          let lat = g2.rotation[1] + v[1] * dt;
          // Tilt stops at the cap instead of bouncing; longitude keeps going.
          if (lat > 85 || lat < -85) {
            lat = Math.max(-85, Math.min(85, lat));
            v[1] = 0;
          }
          g2.rotation = [g2.rotation[0] + v[0] * dt, lat];
          const decay = Math.pow(0.5, dt / COAST_HALF_LIFE);
          v[0] *= decay;
          v[1] *= decay;
          if (Math.hypot(v[0], v[1]) < COAST_STOP / g2.k) {
            g2.coast = null;
            // The idle wait before auto-spin counts from when the globe comes to rest.
            g2.lastInteract = Date.now();
          }
          renderGlobe();
          return;
        }
        if (g2.dragging || g2.hover || g2.fly || panelRef.current) return;
        if (g2.k > 1.15 || Date.now() - g2.lastInteract < 8000) return;
        if (reducedMotion()) return;
        g2.rotation[0] += SPIN_DEG_PER_S * dt;
        renderGlobe();
      });
      inst.current.timer = timer;

      applyOpacity(inst.current, filterRef.current);
      applySelection(inst.current);
      window.addEventListener('resize', onResize);

      // Live-layer points: click (capture phase, before the country under it) and hover.
      const view = () => {
        const gi = inst.current!;
        return { proj: gi.proj, rotation: gi.rotation, k: gi.k };
      };
      const onPointClick = (ev: MouseEvent) => {
        const gi = inst.current;
        if (!gi || gi.dragged) return;
        // A press that only stopped a coast: swallow the click so nothing opens.
        if (Date.now() < gi.noClickUntil) {
          gi.noClickUntil = 0;
          ev.stopPropagation();
          ev.preventDefault();
          return;
        }
        const L = layersRef.current;
        if (!Object.values(L.on).some(Boolean)) return;
        const [x, y] = d3.pointer(ev, host);
        const hit = hitTest(x, y, view(), L.on, L.data);
        if (hit) {
          ev.stopPropagation();
          ev.preventDefault();
          L.pick(hit);
        }
      };
      let raf = 0;
      const onPointHover = (ev: MouseEvent) => {
        if (raf) return;
        raf = requestAnimationFrame(() => {
          raf = 0;
          const gi = inst.current;
          const tip = ltipRef.current;
          if (!gi || !tip) return;
          const L = layersRef.current;
          const [x, y] = d3.pointer(ev, host);
          const hit = Object.values(L.on).some(Boolean) && !gi.dragging ? hitTest(x, y, view(), L.on, L.data) : null;
          if (hit) {
            tip.textContent = overlayLabel(hit, L.data, langRef.current);
            tip.style.left = `${x}px`;
            tip.style.top = `${y}px`;
            tip.classList.add('show');
            gi.svg.style('cursor', 'pointer');
            if (tipRef.current) tipRef.current.classList.remove('show');
          } else if (tip.classList.contains('show')) {
            tip.classList.remove('show');
            gi.svg.style('cursor', 'grab');
            // The point hid the country tooltip; the pointer never left the
            // country, so no mouseenter will bring it back. Restore it here.
            if (gi.hover && tipRef.current) tipRef.current.classList.add('show');
          }
        });
      };
      host.addEventListener('click', onPointClick, true);
      host.addEventListener('mousemove', onPointHover);
      cleanupPoints = () => {
        host.removeEventListener('click', onPointClick, true);
        host.removeEventListener('mousemove', onPointHover);
      };
    };
    let cleanupPoints: (() => void) | null = null;

    const cached = worldFeatures();
    if (cached) {
      build(cached as CountryFeature[]);
    } else {
      // The loader already retries with backoff; if it still fails, offer a
      // Retry button instead of leaving an empty globe until a full reload.
      const tryLoad = () => {
        setAtlasFailed(false);
        loadWorldFeatures()
          .then((f) => build(f as CountryFeature[]))
          .catch(() => !cancelled && setAtlasFailed(true));
      };
      retryAtlasRef.current = tryLoad;
      tryLoad();
    }

    return () => {
      cancelled = true;
      cleanupPoints?.();
      window.removeEventListener('resize', onResize);
      const g = inst.current;
      if (g) {
        g.timer?.stop();
        g.fly?.stop();
        g.svg.remove();
      }
      inst.current = null;
      if (host) host.querySelectorAll('svg').forEach((el) => el.remove());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // --- re-tint on theme change ---
  useEffect(() => {
    const g = inst.current;
    if (!g) return;
    const gt = GLOBE_THEME[theme];
    g.oStops[0].attr('stop-color', gt.ocean[0]);
    g.oStops[1].attr('stop-color', gt.ocean[1]);
    g.oStops[2].attr('stop-color', gt.ocean[2]);
    g.sphere.attr('stroke', gt.sphere);
    g.grat.attr('stroke', gt.grat);
    g.cg.selectAll('path').attr('fill', (d: CountryFeature) => paint(d, theme));
    applySelection(g);
    applyOpacity(g, filterRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theme]);

  // --- re-tint + relabel when live threat data arrives ---
  useEffect(() => {
    const g = inst.current;
    if (!g) return;
    g.cg.selectAll('path').attr('fill', (d: CountryFeature) => paint(d, themeRef.current));
    g.lg.selectAll('text').text((d: any) => {
      const iso = isoOf(d);
      return cname(iso ? byIso3[iso] : undefined, d.properties.name).toUpperCase();
    });
    // Dimming and the selection outline both map shapes to ISO3 through the
    // atlas, and the region filter needs each country's region: before
    // /api/world arrives every shape looks unmatched (whole globe dimmed).
    applyOpacity(g, filterRef.current);
    applySelection(g);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [threat, atlas, byIso3, lang, mode, markets, ready]);

  // --- re-apply filter opacity on filter/query/region change ---
  useEffect(() => {
    const g = inst.current;
    if (!g) return;
    applyOpacity(g, { query, region, filters });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, region, filters]);

  // --- highlight + ease to the selected country ---
  // Rotates to the country and zooms so it fills a good part of the view; on
  // close, eases back to the view (zoom and rotation) the user had before.
  const preFocus = useRef<{ k: number; rotation: [number, number] } | null>(null);
  // Country already flown to: the effect also re-runs when the atlas or the
  // globe arrives late, and must not fly again on every /api/world poll.
  const focused = useRef<string | null>(null);
  const flyTo = (g: GlobeInstance, to: [number, number], k: number, ms: number) => {
    g.coast = null;
    g.fly?.stop();
    g.svg.interrupt();
    g.svg.transition().duration(ms).ease(d3.easeCubicInOut).call(g.zoom.scaleTo as any, k);
    const from: [number, number] = [g.rotation[0], g.rotation[1]];
    const dest: [number, number] = [to[0], to[1]];
    // Take the short way round.
    while (dest[0] - from[0] > 180) dest[0] -= 360;
    while (dest[0] - from[0] < -180) dest[0] += 360;
    const interp = d3.interpolate(from, dest);
    const fly = d3.timer((elapsed) => {
      const gi = inst.current;
      if (!gi) return fly.stop();
      const t = d3.easeCubicInOut(Math.min(1, elapsed / ms));
      gi.rotation = interp(t) as [number, number];
      gi.render();
      if (t >= 1) {
        fly.stop();
        gi.fly = null;
      }
    });
    g.fly = fly;
  };
  useEffect(() => {
    const g = inst.current;
    if (!g) return;
    applySelection(g);
    if (!panelIso3) {
      focused.current = null;
      const back = preFocus.current;
      preFocus.current = null;
      if (back) flyTo(g, back.rotation, back.k, 650);
      return;
    }
    if (focused.current === panelIso3) return;
    // Not found yet when the panel opened before /api/world loaded (no atlas
    // to map shapes to ISO3); the [atlas] dependency retries once it arrives.
    const feat = (g.cg.selectAll('path').data() as any[]).find((d) => isoOf(d) === panelIso3);
    if (!feat) return;
    focused.current = panelIso3;
    if (preFocus.current == null) preFocus.current = { k: g.k, rotation: [g.rotation[0], g.rotation[1]] };
    // Angular radius of the country: furthest bounding-box corner from its centre.
    const [[x0, y0], [x1, y1]] = d3.geoBounds(feat);
    const c = feat.__centroid as [number, number];
    const span = Math.max(
      ...[
        [x0, y0],
        [x0, y1],
        [x1, y0],
        [x1, y1],
      ].map((p) => d3.geoDistance(c, p as [number, number])),
    );
    const targetK = Math.max(1, Math.min(FOCUS_MAX_K, 0.42 / Math.sin(Math.min(Math.PI / 2, Math.max(0.02, span)))));
    const [lon, lat] = c;
    flyTo(g, [-lon, Math.max(-60, Math.min(60, -lat))], targetK, 750);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panelIso3, atlas, ready]);

  // The zoom controls render into the app's left column (#zoom-slot) so they
  // stack under the other panels instead of floating at a fixed offset.
  const [zoomSlot, setZoomSlot] = useState<HTMLElement | null>(null);
  useEffect(() => setZoomSlot(document.getElementById('zoom-slot')), []);

  const zoomBy = (factor: number) => {
    const g = inst.current;
    if (!g) return;
    g.svg.transition().duration(280).call(g.zoom.scaleBy as any, factor);
  };
  const resetView = () => {
    const g = inst.current;
    if (!g) return;
    g.svg.transition().duration(350).call(g.zoom.scaleTo as any, 1);
  };

  useEffect(() => {
    drawLayersRef.current();
  }, [layers.on, layers.data, layers.picked, lang]);

  return (
    <div className="stage">
      <div className="globe" ref={hostRef}>
        <canvas className="glayer" ref={canvasRef} />
        <div className="ltip" ref={ltipRef} />
        <div className="gload" ref={loadRef}>
          {atlasFailed ? (
            <>
              {t('globe.unavailable')}{' '}
              <button className="gload-retry" onClick={() => retryAtlasRef.current?.()}>
                {t('globe.retry')}
              </button>
            </>
          ) : (
            t('globe.loading')
          )}
        </div>
      </div>
      <div className="tip" ref={tipRef}>
        <div className="tipn">
          <span className="tipdot" ref={tipDotRef} />
          <span ref={tipNameRef} />
        </div>
        <div className="tipt" ref={tipSubRef} />
      </div>
      {zoomSlot &&
        createPortal(
          <div className="gctl glass">
            <button onClick={() => zoomBy(1.6)} aria-label={t('globe.zoomIn')}>
              +
            </button>
            <button onClick={() => zoomBy(1 / 1.6)} aria-label={t('globe.zoomOut')}>
              −
            </button>
            <button onClick={resetView} aria-label={t('globe.zoomReset')} className="gctl-reset">
              ⟲
            </button>
          </div>,
          zoomSlot,
        )}
      <div className="hint">
        {t('globe.hint')}
      </div>
    </div>
  );
}
