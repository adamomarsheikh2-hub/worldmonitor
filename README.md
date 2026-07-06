# Asteria Sentinel — Country Intelligence Dashboard

A high-end capital-markets / wealth-intelligence dashboard built around an interactive 3D globe.
Rotate the globe and click any country to open its intelligence dossier. Every country is tinted by a
traffic-light **News Relevance Score** (green = high, yellow = moderate, red = dormant), read through
the lens of **UAE** strategic relevance.

## Stack

- **Frontend:** React 18 + TypeScript + Vite, D3 v7 (`geoOrthographic`) + topojson-client for the globe
- **Backend:** Express (run with `tsx`) — serves the built SPA and a small JSON API
- **Database:** Postgres in production (Railway add-on); a JSON-file store is used automatically for
  local dev when no `DATABASE_URL` is set
- Plain CSS with custom-property theming (warm ↔ navy)

The world geometry (`public/countries-110m.json`) is vendored locally, so the app runs offline.

## Getting started

```bash
npm install
npm run dev        # runs the API (:8080) and Vite client (:5173) together
npm run build      # typecheck (client + server) + production build to dist/
npm start          # run the production server (serves dist/ + /api) on $PORT
npm run typecheck  # types only, client + server
```

Open http://localhost:5173. In dev, Vite proxies `/api` to the backend, so there's no CORS setup.
Copy `.env.example` to `.env` if you want to point local dev at a real Postgres.

## Backend & persistence

The only server-side state today is the user's **My List** (bookmarks + high-priority flags, with a
`note` column reserved for later). It's stored per the single-principal model — no auth.

API:

| Method | Route              | Purpose                                        |
| ------ | ------------------ | ---------------------------------------------- |
| GET    | `/api/health`      | Health check (used by Railway)                 |
| GET    | `/api/list`        | Load `{ saved, prio, notes }` maps             |
| PATCH  | `/api/list/:id`    | Upsert `{ saved?, prio?, note? }`; returns maps |

The frontend hydrates My List from `/api/list` on load and persists toggles via `PATCH`, keeping
`localStorage` as an offline fallback mirror. All backend calls go through `src/services/api.ts` —
that's the single seam where future **real data-source** endpoints (e.g. `getCountries`, `getNews`)
will be added, so swapping the bundled fixtures for live data is a localized change.

Storage is chosen at boot in `server/src/store.ts`:

- `DATABASE_URL` set → **Postgres** (`list_marks` table, auto-created on start)
- otherwise → **JSON file** at `server/.data/list.json` (dev only, gitignored)

## Deploying to Railway

1. Create a Railway project from this repo.
2. Add the **Postgres** plugin — Railway injects `DATABASE_URL` automatically.
3. Deploy. `railway.json` already sets the build (`npm run build`), start (`npm start`), and health
   check (`/api/health`). Railway provides `PORT`; the server binds it.
4. (Optional) Set `DATABASE_SSL=true` only if you connect over an external/public Postgres URL.

No other configuration is required.

## Features

- **Globe home** — drag to rotate, idle auto-rotation, hover tooltip, click a profiled country to open
  its dossier (unprofiled countries flash a toast). Score-tinted fills, re-tinted live on theme change.
- **UAE Lens filters** — 9 multi-select pills + search + region. Non-matching countries dim on the
  globe; the high-impact feed filters in step.
- **Country view** — header + score badge, UAE Intelligence Brief hero, risk/deal/region metrics,
  relationship strip, and 5 sections (Opportunities, Live Market Signals, Financial Centre
  Intelligence, Market Snapshot with a line chart, Relationship Intelligence) behind a sliding pill bar.
- **News Detail modal** — score strip, full brief, why-it-matters, opportunity/risk, recommended
  action, related sectors & countries, Save / Mark-High-Priority toggles (persisted server-side).
- **My List drawer** — Bookmarks and High-Priority sections, backed by the API.
- **Theme** — warm (default) and navy, persisted to `localStorage['uaeHubTheme']`.

## Project structure

```
src/
  App.tsx                 # view composition
  main.tsx                # entry + AppProvider
  index.css               # design tokens + all component styles
  types.ts                # shared domain models
  data/                   # COUNTRIES, SCORE_TIERS, GLOBE_SCORES, UAE_FILTERS, BRIEF, HIGH_IMPACT
  lib/                    # scoring, tints, chart geometry, filters, constants
  hooks/useClock.ts
  services/api.ts         # backend client (My List; future data endpoints)
  state/AppContext.tsx    # central app state + API sync + persistence
  components/             # TopBar, FilterBar, Globe, RightRail, Legend, Toast,
                          #   CountryView, NewsModal, MyListDrawer, icons
server/
  src/index.ts            # Express app: /api + static SPA, binds $PORT
  src/store.ts            # Postgres store + JSON-file fallback
public/countries-110m.json  # vendored world-atlas TopoJSON
railway.json              # Railway build/start/healthcheck
.env.example
```

## Persisted keys

`localStorage`: `uaeHubTheme`, `uaeHubSaved`, `uaeHubPrio` (the last two mirror the backend for offline
resilience). Server: `list_marks` (Postgres) or `server/.data/list.json` (dev).
