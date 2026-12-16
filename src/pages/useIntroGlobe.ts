import { useEffect, useRef, type RefObject } from 'react';
import * as d3 from 'd3';
import { loadWorldFeatures } from '../lib/worldAtlas';
import { globeHandoff } from '../lib/globeHandoff';

type Palette = Record<string, string>;

// Globe palette per theme (ocean, land, tiers, strokes).
const PAL: Record<'navy' | 'light', Palette> = {
  navy: {
    oceanIn: '#1f3157',
    oceanOut: '#0b1327',
    land: '#33456e',
    border: 'rgba(165,188,232,.24)',
    grat: 'rgba(150,175,225,.13)',
    rim: 'rgba(120,150,210,.30)',
    green: '#86b98a',
    gold: '#d2ad46',
    pink: '#eccec9',
    cream: '#e7ddb4',
    mint: '#cfe7db',
  },
  light: {
    oceanIn: '#e6ecf5',
    oceanOut: '#ccd6e4',
    land: '#bcc7da',
    border: 'rgba(40,64,110,.22)',
    grat: 'rgba(40,64,110,.10)',
    rim: 'rgba(40,64,110,.20)',
    green: '#6fa87a',
    gold: '#c6a13e',
    pink: '#dcb0aa',
    cream: '#cdbd82',
    mint: '#a7cdb9',
  },
};

// Country relevance tiers by world-atlas properties.name.
const HL: Record<string, string> = {
  'United Arab Emirates': 'green',
  'Saudi Arabia': 'green',
  'United States of America': 'green',
  Oman: 'green',
  Qatar: 'green',
  'United Kingdom': 'gold',
  India: 'gold',
  Australia: 'gold',
  Russia: 'pink',
  Egypt: 'pink',
  Turkey: 'pink',
  'Türkiye': 'pink',
  Nigeria: 'pink',
  'South Africa': 'pink',
  Iran: 'pink',
  Brazil: 'pink',
  Canada: 'cream',
  France: 'cream',
  Spain: 'cream',
  Italy: 'cream',
  Germany: 'cream',
  China: 'mint',
  Kazakhstan: 'mint',
  Japan: 'mint',
  Indonesia: 'mint',
};

const SPEED = 5; // deg/sec auto-rotation

/* eslint-disable @typescript-eslint/no-explicit-any */

/** Canvas d3-geo orthographic globe: auto-rotate + drag, re-tinted by theme. */
export function useIntroGlobe(
  boxRef: RefObject<HTMLDivElement>,
  canvasRef: RefObject<HTMLCanvasElement>,
  light: boolean,
): void {
  const lightRef = useRef(light);
  lightRef.current = light;

  useEffect(() => {
    const box = boxRef.current;
    const canvas = canvasRef.current;
    if (!box || !canvas) return;

    const graticule = d3.geoGraticule10();
    const state = {
      rotation: [-20, -14] as [number, number],
      paused: false,
      dragging: false,
      r: 0,
      dpr: 1,
      proj: null as d3.GeoProjection | null,
      path: null as d3.GeoPath | null,
      ctx: null as CanvasRenderingContext2D | null,
      countries: null as any[] | null,
      last: 0,
      pt: { x: 0, y: 0 },
    };
    let raf = 0;
    let resumeTimer: ReturnType<typeof setTimeout> | null = null;

    const sizeCanvas = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const r = Math.max(220, Math.min(vh * 0.62, vw * 0.6));
      state.r = r;
      const D = r * 2;
      const cx = vw * (vw < 820 ? 1.02 : 0.985);
      const cy = vh * 0.5;
      box.style.left = `${cx - r}px`;
      box.style.top = `${cy - r}px`;
      box.style.width = `${D}px`;
      box.style.height = `${D}px`;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      state.dpr = dpr;
      canvas.width = Math.round(D * dpr);
      canvas.height = Math.round(D * dpr);
      canvas.style.width = `${D}px`;
      canvas.style.height = `${D}px`;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      state.ctx = ctx;
      state.proj = d3
        .geoOrthographic()
        .translate([r, r])
        .scale(r - 2)
        .clipAngle(90)
        .rotate(state.rotation);
      state.path = d3.geoPath(state.proj, ctx as any);
    };

    const fillFor = (f: any, pal: Palette): string => {
      const n: string | undefined = f?.properties?.name;
      const k = n ? HL[n] : undefined;
      return k && pal[k] ? pal[k] : pal.land;
    };

    const draw = () => {
      const { ctx, path, r, dpr } = state;
      if (!ctx || !path || !r) return;
      const pal = PAL[lightRef.current ? 'light' : 'navy'];
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, r * 2, r * 2);

      const g = ctx.createRadialGradient(r * 0.66, r * 0.48, r * 0.12, r, r, r);
      g.addColorStop(0, pal.oceanIn);
      g.addColorStop(1, pal.oceanOut);
      ctx.beginPath();
      path({ type: 'Sphere' } as any);
      ctx.fillStyle = g;
      ctx.fill();

      ctx.beginPath();
      path(graticule as any);
      ctx.lineWidth = 0.6;
      ctx.strokeStyle = pal.grat;
      ctx.stroke();

      if (state.countries) {
        for (const f of state.countries) {
          ctx.beginPath();
          path(f as any);
          ctx.fillStyle = fillFor(f, pal);
          ctx.fill();
          ctx.lineWidth = 0.5;
          ctx.strokeStyle = pal.border;
          ctx.stroke();
        }
      }

      ctx.beginPath();
      ctx.arc(r, r, r - 1, 0, 2 * Math.PI);
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = pal.rim;
      ctx.stroke();
    };

    const animate = (ts: number) => {
      raf = requestAnimationFrame(animate);
      if (!state.last) state.last = ts;
      const dt = Math.min(0.05, (ts - state.last) / 1000);
      state.last = ts;
      if (!state.paused && state.proj) {
        state.rotation[0] -= SPEED * dt;
        state.proj.rotate(state.rotation);
      }
      // hand the live rotation to the dashboard globe for a seamless handoff
      globeHandoff.rotation = [state.rotation[0], state.rotation[1]];
      draw();
    };

    const onDown = (e: PointerEvent) => {
      state.dragging = true;
      state.paused = true;
      state.pt = { x: e.clientX, y: e.clientY };
      try {
        (e.target as Element).setPointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
    };
    const onMove = (e: PointerEvent) => {
      if (!state.dragging || !state.proj) return;
      const dx = e.clientX - state.pt.x;
      const dy = e.clientY - state.pt.y;
      state.pt = { x: e.clientX, y: e.clientY };
      const k = 0.3;
      state.rotation[0] += dx * k;
      state.rotation[1] = Math.max(-88, Math.min(88, state.rotation[1] - dy * k));
      state.proj.rotate(state.rotation);
    };
    const onUp = () => {
      if (!state.dragging) return;
      state.dragging = false;
      if (resumeTimer) clearTimeout(resumeTimer);
      resumeTimer = setTimeout(() => {
        if (!state.dragging) state.paused = false;
      }, 1600);
    };
    const onResize = () => sizeCanvas();

    sizeCanvas();
    raf = requestAnimationFrame(animate);

    loadWorldFeatures()
      .then((f) => {
        // Microstates are points here; the intro has no use for the dots.
        state.countries = f.filter((c) => !c.properties.micro);
      })
      .catch(() => {});

    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('resize', onResize);

    return () => {
      cancelAnimationFrame(raf);
      if (resumeTimer) clearTimeout(resumeTimer);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('resize', onResize);
    };
  }, [boxRef, canvasRef]);
}
