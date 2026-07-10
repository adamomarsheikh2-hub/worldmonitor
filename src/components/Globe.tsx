import { useEffect, useLayoutEffect, useRef } from 'react';
import * as d3 from 'd3';
import { useApp } from '../state/AppContext';
import { useData } from '../state/DataContext';
import { COUNTRIES, SCORE_TIERS } from '../data/countries';
import { MONITORED } from '../data/monitored';
import { GLOBE_THEME, NEUTRAL_TINT, fillFor, tierKey } from '../lib/scoring';
import { anyConstraint, matchCountry } from '../lib/filters';
import { globeHandoff } from '../lib/globeHandoff';
import { loadWorldFeatures, worldFeatures } from '../lib/worldAtlas';
import type { ThemeName } from '../types';

interface CountryFeature {
  type: 'Feature';
  properties: { name: string };
  geometry: unknown;
}

// d3 selections are loosely typed here to keep the port readable.
/* eslint-disable @typescript-eslint/no-explicit-any */
interface GlobeInstance {
  svg: any;
  proj: d3.GeoProjection;
  path: d3.GeoPath;
  sphere: any;
  grat: any;
  cg: any;
  oStops: any[];
  rotation: [number, number];
  sens: number;
  timer: d3.Timer | null;
  dragging: boolean;
  dragged: boolean;
  hover: string | null;
}

export function Globe() {
  const { theme, query, region, filters, selectCountry } = useApp();
  const { wfviTier } = useData();

  // WFVI alert tier overrides the static news tint for monitored countries, so
  // high-flight-risk markets glow red on the globe (spec's alert-status map).
  const wfviTierRef = useRef<Record<string, 'red' | 'yellow' | 'green'>>(wfviTier);
  wfviTierRef.current = wfviTier;
  const paint = (name: string, th: ThemeName): string => {
    const tier = wfviTierRef.current[name];
    return tier ? SCORE_TIERS[tier].tint : fillFor(name, th);
  };

  const hostRef = useRef<HTMLDivElement>(null);
  const loadRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const tipDotRef = useRef<HTMLSpanElement>(null);
  const tipNameRef = useRef<HTMLSpanElement>(null);
  const tipSubRef = useRef<HTMLDivElement>(null);

  const inst = useRef<GlobeInstance | null>(null);

  // Latest state, readable from long-lived D3 callbacks without re-init.
  const themeRef = useRef<ThemeName>(theme);
  const filterRef = useRef({ query, region, filters });
  const selectRef = useRef(selectCountry);
  themeRef.current = theme;
  filterRef.current = { query, region, filters };
  selectRef.current = selectCountry;

  const applyOpacity = (g: GlobeInstance, fs: { query: string; region: string; filters: Record<string, boolean> }) => {
    const active = anyConstraint(fs);
    g.cg
      .selectAll('path')
      .attr('opacity', (d: CountryFeature) =>
        !active ? 1 : matchCountry(d.properties.name, fs) ? 1 : 0.22,
      );
  };

  // --- init once (synchronous when the atlas is already preloaded → no flash) ---
  useLayoutEffect(() => {
    let cancelled = false;
    const host = hostRef.current;
    if (!host) return;

    const gt0 = GLOBE_THEME[themeRef.current];

    const renderGlobe = () => {
      const g = inst.current;
      if (!g) return;
      g.proj.rotate([g.rotation[0], g.rotation[1], 0]);
      g.sphere.attr('d', g.path as any);
      g.grat.attr('d', g.path as any);
      g.cg.selectAll('path').attr('d', g.path as any);
    };

    const layout = () => {
      const g = inst.current;
      if (!g || !host) return;
      const w = host.clientWidth;
      const h = host.clientHeight;
      g.svg.attr('width', w).attr('height', h);
      const R = Math.min(w, h) / 2 - 26;
      g.proj.scale(R).translate([w / 2, h / 2]);
      g.sens = 90 / R;
      renderGlobe();
    };

    const onResize = () => layout();

    const enter = (d: CountryFeature) => {
      const g = inst.current;
      const name = d.properties.name;
      if (g) g.hover = name;
      // Prefer the live WFVI alert tier for the tooltip dot; fall back to the
      // static news tier.
      const tier = wfviTierRef.current[name] ?? tierKey(name);
      const t = tier ? SCORE_TIERS[tier] : null;
      const monitored = !!COUNTRIES[name] || !!MONITORED[name];
      if (tipRef.current) tipRef.current.classList.add('show');
      if (tipDotRef.current) tipDotRef.current.style.background = t ? t.tint : NEUTRAL_TINT;
      if (tipNameRef.current) tipNameRef.current.textContent = name;
      if (tipSubRef.current) {
        tipSubRef.current.textContent = monitored
          ? 'Monitored · click to open'
          : t
            ? `${t.label} · no profile`
            : 'No data';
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

      cg.selectAll('path')
        .data(features as any[])
        .join('path')
        .attr('class', (d: any) =>
          COUNTRIES[d.properties.name] || MONITORED[d.properties.name] ? 'country prof' : 'country',
        )
        .attr('fill', (d: any) => paint(d.properties.name, themeRef.current))
        .attr('stroke', gt0.stroke)
        .attr('stroke-width', 0.5)
        .on('mouseenter', (_ev: any, d: any) => enter(d))
        .on('mouseleave', () => leave())
        .on('click', (_ev: any, d: any) => {
          if (!inst.current?.dragged) selectRef.current(d.properties.name);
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

      inst.current = {
        svg,
        proj,
        path,
        sphere,
        grat,
        cg,
        oStops,
        rotation: startRotation,
        sens: 0.5,
        timer: null,
        dragging: false,
        dragged: false,
        hover: null,
      };

      layout();
      if (loadRef.current) loadRef.current.style.display = 'none';

      let v0: [number, number] = [0, 0];
      let r0: [number, number] = [startRotation[0], startRotation[1]];
      const drag = d3
        .drag<SVGSVGElement, unknown>()
        .on('start', (ev: any) => {
          const g2 = inst.current;
          if (!g2) return;
          g2.dragging = true;
          g2.dragged = false;
          v0 = [ev.x, ev.y];
          r0 = [g2.rotation[0], g2.rotation[1]];
        })
        .on('drag', (ev: any) => {
          const g2 = inst.current;
          if (!g2) return;
          const dx = ev.x - v0[0];
          const dy = ev.y - v0[1];
          if (Math.abs(dx) + Math.abs(dy) > 4) g2.dragged = true;
          const s = g2.sens;
          g2.rotation = [r0[0] + dx * s, Math.max(-72, Math.min(72, r0[1] - dy * s))];
          renderGlobe();
        })
        .on('end', () => {
          const g2 = inst.current;
          if (!g2) return;
          g2.dragging = false;
          setTimeout(() => {
            if (inst.current) inst.current.dragged = false;
          }, 60);
        });

      svg
        .call(drag as any)
        .style('cursor', 'grab')
        .on('mousedown.cur', () => svg.style('cursor', 'grabbing'))
        .on('mouseup.cur', () => svg.style('cursor', 'grab'));

      const timer = d3.timer(() => {
        const g2 = inst.current;
        if (!g2) return;
        if (g2.dragging || g2.hover) return;
        g2.rotation[0] += 0.045;
        renderGlobe();
      });
      inst.current.timer = timer;

      applyOpacity(inst.current, filterRef.current);
      window.addEventListener('resize', onResize);
    };

    // Build synchronously if the atlas was already preloaded (came from intro),
    // else fetch first. Synchronous build in useLayoutEffect paints before the
    // browser shows the frame → no empty gap / flash on the handoff.
    const cached = worldFeatures();
    if (cached) {
      build(cached);
    } else {
      loadWorldFeatures()
        .then((f) => build(f))
        .catch(() => {
          if (loadRef.current) {
            loadRef.current.textContent =
              'Globe data unavailable — use the side panel to open countries.';
          }
        });
    }

    return () => {
      cancelled = true;
      window.removeEventListener('resize', onResize);
      const g = inst.current;
      if (g) {
        g.timer?.stop();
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
    g.cg
      .selectAll('path')
      .attr('fill', (d: CountryFeature) => paint(d.properties.name, theme))
      .attr('stroke', gt.stroke);
    applyOpacity(g, filterRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theme]);

  // --- re-tint when live WFVI alert tiers arrive/change ---
  useEffect(() => {
    const g = inst.current;
    if (!g) return;
    g.cg
      .selectAll('path')
      .attr('fill', (d: CountryFeature) => paint(d.properties.name, themeRef.current));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wfviTier]);

  // --- re-apply filter opacity on filter/query/region change ---
  useEffect(() => {
    const g = inst.current;
    if (!g) return;
    applyOpacity(g, { query, region, filters });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, region, filters]);

  return (
    <div className="stage">
      <div className="globe" ref={hostRef}>
        <div className="gload" ref={loadRef}>
          Acquiring global intelligence…
        </div>
      </div>
      <div className="tip" ref={tipRef}>
        <div className="tipn">
          <span className="tipdot" ref={tipDotRef} />
          <span ref={tipNameRef} />
        </div>
        <div className="tipt" ref={tipSubRef} />
      </div>
      <div className="hint">
        <span className="hintk">Drag</span> to rotate · <span className="hintk">Click</span> a
        country
      </div>
    </div>
  );
}
