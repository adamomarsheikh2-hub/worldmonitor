# Asteria Sentinel — Country Intelligence Dashboard

A high-end capital-markets / wealth-intelligence dashboard built around an interactive 3D globe.
Rotate the globe and click any country to open its intelligence dossier. Every country is tinted by a
traffic-light **News Relevance Score** (green = high, yellow = moderate, red = dormant), read through
the lens of **UAE** strategic relevance.

This is a faithful implementation of the `design_handoff_asteria_sentinel` spec.

## Stack

- **React 18 + TypeScript + Vite**
- **D3 v7** (`geoOrthographic`) + **topojson-client** for the globe
- Plain CSS with custom-property theming (warm ↔ navy)
- No backend / APIs — all intelligence data is static fixtures under `src/data/`. The world geometry
  (`public/countries-110m.json`) is vendored locally, so the app runs fully offline.

## Getting started

```bash
npm install
npm run dev        # start the dev server (http://localhost:5173)
npm run build      # typecheck + production build to dist/
npm run preview    # preview the production build
npm run typecheck  # types only
```

## Features

- **Globe home** — drag to rotate, idle auto-rotation, hover tooltip, click a profiled country to open
  its dossier (unprofiled countries flash a toast). Score-tinted country fills, re-tinted live on theme
  change.
- **UAE Lens filters** — 9 multi-select pills + search + region select. Non-matching countries dim on
  the globe; the high-impact feed filters in step.
- **Country view** — full dossier: header + score badge, UAE Intelligence Brief hero, risk/deal/region
  metrics, relationship strip, and 5 sections (Opportunities, Live Market Signals, Financial Centre
  Intelligence, Market Snapshot with a line chart, Relationship Intelligence) behind a sliding pill bar.
- **News Detail modal** — 5-cell score strip, full brief, why-it-matters, opportunity/risk, recommended
  action, related sectors & countries, Save / Mark-High-Priority toggles.
- **My List drawer** — Bookmarks and High-Priority sections, persisted to `localStorage`.
- **Theme** — warm (default) and navy, persisted to `localStorage['uaeHubTheme']`.

## Project structure

```
src/
  App.tsx                 # view composition
  main.tsx                # entry + AppProvider
  index.css               # design tokens + all component styles
  types.ts                # shared domain models
  data/
    countries.ts          # COUNTRIES, SCORE_TIERS, GLOBE_SCORES
    uaeData.ts            # UAE_FILTERS, ACTION_TONE, BRIEF, HIGH_IMPACT, REGIONS
  lib/
    scoring.ts            # tiers, tints, globe palette, chart geometry
    filters.ts            # matchCountry / matchNews / anyConstraint
    constants.ts          # section list, opp order, upcoming visits, updates, LS keys
  hooks/useClock.ts       # live GST clock
  state/AppContext.tsx    # central app state + actions + persistence
  components/
    TopBar, FilterBar, Globe, RightRail, Legend, Toast,
    CountryView, NewsModal, MyListDrawer, icons
public/
  countries-110m.json     # vendored world-atlas TopoJSON
```

## Persisted keys

`uaeHubTheme`, `uaeHubSaved`, `uaeHubPrio` (kept from the prototype for continuity).

## Notes

- Data shapes match the handoff 1:1, so wiring a real API later is a matter of swapping the fixtures in
  `src/data/` for fetched data of the same shape.
