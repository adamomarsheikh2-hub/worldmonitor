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

## Live data

The backend ingests **real data** from free/keyless sources and serves it to the frontend:

- **Fast start: publisher RSS** — official feeds from BBC News, Al Jazeera, UN News, DW and The
  Guardian (`server/src/providers/rss.ts`) are fetched in parallel on boot and published within
  seconds, then refreshed every 10 min. The slower per-country ingest and threat sweep run in
  parallel behind them (Google News requests share one rate limiter), GDELT runs in its own lane,
  and the last state is saved to Postgres and restored at boot.
- **Provenance** — every news item carries its publisher, original URL, publication time,
  retrieval time and the adapter that fetched it. AI summaries are only written from retrieved
  text (the article body, else the publisher's own summary) and are labelled as AI-generated
  with the model that wrote them; items with only a headline are not summarised.

- **News** — Google News RSS per country → a rule-based neutral scorer (`server/src/lib/score.ts`)
  assigns tags, sectors, relevance/deal/risk levels, a recommended action, a 0–100 score and tier.
- **AI analysis pass (optional)** — if `OPENROUTER_API_KEY` is set, every feed item with retrieved
  text is enriched through OpenRouter (`server/src/providers/analysis.ts`, client in `llm.ts`; production
  runs `deepseek/deepseek-v4.1-flash-1017` via `OPENROUTER_MODELS`) with written analysis: Full Detail,
  Why-it-matters, Opportunity, Risk, recommended action, and refined levels. Cached by item id. The only
  limit is a daily spending guard (`OPENROUTER_DAILY_LIMIT`, default 45), with 30% kept for briefs and
  chat. Without a key it falls back to templated rule-based prose.
- **Article-body extraction** — before the LLM pass, `server/src/providers/article.ts` resolves the
  Google News redirect to the publisher URL and readability-extracts the article body so the model
  analyses real content, not just the headline. Best-effort (~half of publishers allow it; paywalled /
  bot-blocked ones fall back to headline-only).
- **Per-country dossier** — Live Market Signals, Financial Centre Intelligence and Agreements are built
  from targeted per-country news (`server/src/lib/feeds.ts`).
- **Economics** — World Bank Open Data for real GDP, GDP growth and FDI, overlaid on the Market
  Snapshot. Wealth stats with no free API (UHNWIs, billionaires, family offices) stay curated. So do
  Opportunities (target company lists) and Relationship history — those are curated/first-party.
- **Ships (AIS)** — Digitraffic (Baltic) and Open Waters AIS (keyless, chokepoints worldwide via
  AISHub); aisstream.io until it shuts down on 2026-12-31. Terms, limits, attribution and coverage:
  [docs/providers/ais.md](docs/providers/ais.md).

Ingestion runs on server boot and every 30 min, cached in memory (no DB persistence yet — on restart
it re-fetches). It **publishes real headlines immediately**, then upgrades them with the LLM pass in
the background. The frontend loads it via `DataProvider` (polling every 90s) and **falls back to the
static fixtures** if the feed is empty or unreachable, so the UI is never blank.

## Country threat score (method `threat-v2`)

Built from the threat score design (Dec 2026), in `server/src/scoring/`. v2 replaces v1.1's weighted
average after a root-cause review: v1.1 used verified violence only in its baseline (≈14% of the
score), averaged quiet channels into wars, measured fighting as a share of all coverage (so
diplomacy-heavy coverage diluted wars) and credited attacks only to the country hit. Ukraine scored
48 with 6,195 UCDP-verified deaths in a month; Israel 29. The additive structure follows
[axonia.us](https://axonia.us/docs), with UCDP data in place of its hand-curated conflict list.

- **Events table** (`events.ts`) — every source writes events (time, country, source, reliability,
  channel, severity 0–3, story cluster, evidence URL); the scorer reads only from it. Postgres on
  Railway, in memory for local dev. Kept 35 days.
- **Pipeline** (`pipeline.ts`) — de-duplicates syndicated copies by title similarity (`cluster.ts`),
  attributes each story to the country where it happened or that was targeted (`attribution.ts`),
  and classifies it by fixed rules (`rules.ts`): conflict needs an action plus a weapon or armed
  actor; negations, threats, forecasts, history and fiction count as information.
- **Fact extraction** (`extract.ts`) — DeepSeek reads each rule-flagged story once and extracts facts
  only (kind of event, deaths stated, hypothetical/denied, where, an event label). Rules turn those
  facts into channel and severity; the model never sets a number.
- **Score** (`scorer.ts`, every 15 min) — parts are **added**, and the breakdown adds up exactly:
  - *Structural risk* (3–58) = 3 + 15 × World Bank political stability + 40 × UCDP verified deaths per
    month over the latest 90 days of candidate events (log scale, 1,500/month = full). Deaths count
    where they happened, plus 0.6 × deaths in other countries' events where the country's government
    fought (Russia for Ukraine, Israel for Gaza).
  - *Fighting, 7 days* (0–25) — volume of conflict stories (severity × reliability × duplicate
    damping × 3-day half-life), not their share of coverage. A direct attack also counts for the
    attacker at 0.6 ("Israeli strikes on Gaza" → Israel). News-only fighting counts half until UCDP
    verifies violence in the country. Several reports of one incident within 48 h (same death toll,
    or the same distinctive words) count about once.
  - *Fighting, last 24 h* (0–10), *Hazards* (0–15, news incidents and GDACS alerts), *Unrest*
    (0–10), *News surge* (0–5, needs 5 days of history).
  - Verified deaths (up to 40) outweigh headline volume (up to 35): English-language coverage is
    uneven (Colombia or Kuwait get far more wire copies than Ethiopia or Burkina Faso).
  - *Ceasefires & talks* (down to −6) — truce, ceasefire and talks reporting, only where there is fighting.
  - *UCDP war floor* — state-based deaths (located + 0.6 × abroad) annualised from the 90-day window of at
    least 1,000/yr (UCDP's war threshold) plus a direct-attack report this week lift the score to at
    least 55, rising on a log scale to 85 at 30,000/yr; at least 100 deaths/yr in the country plus
    an attack report → at least 30. *Severe* is reserved for UCDP war-level violence: otherwise the
    news-derived parts are scaled to stop at 74.
  - Bands (fixed): Severe 75, High 55, Elevated 40, Guarded 25, else Stable. Every run is saved to
    `score_snapshots` (14 days, filtered by method version).
- **Sources**
  - *GDACS* (European Commission JRC / UN OCHA, `gdacs.ts`) — disaster alerts per country, every
    30 min, no key. No licence stated (disclaimer only); credited as GDACS.
  - *World Bank WGI Political Stability* (`GOV_WGI_PV.EST`, `baseline.ts`) — yearly, CC BY 4.0.
  - *UCDP* (Uppsala Conflict Data Program, `ucdp.ts`) — the Organized Violence country-year dataset
    (two previous years, final) and the Candidate GED monthly event files (this year, preliminary,
    1–2 months behind), including violence type and the governments on each side. Bulk downloads, no
    key (UCDP's API needs a token); CC BY 4.0, cite UCDP. Gaza and West Bank events are moved from
    Israel to Palestine by location. A 90-day window ending more than 150 days ago is treated as
    missing (annual history is used). Rebuilt weekly.
- **Safeguards on every story**, including those DeepSeek labelled: history, anniversaries, funding
  and aid news, forecasts and threats, sport and denials don't count as events; running totals
  ("killed 60,000 since 2021", "in the past 6 months") don't count as one event's toll; foiled or
  alleged coups count low; nationality words ("Indian crew", "Chinese chef") and names containing a
  place ("Indian Ocean", "Paris Hilton") don't select a country.
- **Score messages** are sent as translatable keys (`lines`) next to the English text, so the panel
  can show them in German.
- **Not yet**: military aircraft and ships, cyber, Telegram corroboration, score smoothing, the
  global index.

## Abu Dhabi Global Intelligence Platform

On top of the country dossier, the app implements the free-data-buildable half of
the *Abu Dhabi Global Intelligence Platform* technical spec: the WFVI board,
alerts and policy-passage predictions. Open it from the top-bar **Intelligence** button.
(The earlier capital-flow, capital-destination and target-list views have been removed.)

- **WFVI (Wealth Flight Vulnerability Index)** — a live 0–100 score per
  jurisdiction (`server/src/lib/wfvi.ts`), a weighted composite of four
  sub-scores exactly per the spec: **Policy Risk 40% · Social Sentiment 25% ·
  Corporate Restructuring 20% · Macro Stability 15%**, with alert thresholds
  (Low/Medium/High/Critical), velocity (Δ) detection and a rolling trend line.
- **Signal sources (all free / keyless):** Google News (per-jurisdiction,
  UAE-lens scored) feeds Social + Corporate; **GDELT 2.0** tone/instability
  (`providers/gdelt.ts`) feeds Macro Stability; **legislative/policy feeds**
  (`providers/policy.ts`) — the official **UK Parliament Bills API** plus
  targeted tax/wealth news — feed Policy Risk. Each policy item is run through a
  heuristic version of the spec's NLP pipeline (classify type / severity /
  affected wealth segment / passage probability).
- **Target-market tiers** (`server/src/data/countries.ts`) — Tier 1 primary
  outflow markets, Tier 2 competitor hubs, Tier 3 SPV/foundation jurisdictions,
  with key wealth structures. The spec's UHNWI/HNWI and millionaire-flow figures
  are unsourced, so they are neither shown nor used in the WFVI score.
- **Prediction layer** (`server/src/lib/predict.ts`) — heuristic **Policy
  Passage** (odds a pending policy is enacted).
- **Alerts + live push** — active alerts (Medium and above) surface in a
  top-bar ticker and the dashboard; the server pushes fresh WFVI + alerts to the
  client over **Server-Sent Events** (`GET /api/stream`), so the board updates
  without polling. The globe re-tints monitored countries by alert level.
- **Per-country intelligence panel** — the country dossier leads with the WFVI
  gauge, sub-score breakdown, classified policy signals, wealth-concentration
  figures and domestic-wealth sector mix.

Endpoints: `/api/wfvi`, `/api/alerts`, `/api/predictions` (policy passage),
`/api/tiers`, `/api/profiles`, and the SSE `/api/stream`.

> The wealth figures are curated/illustrative —
> the spec sources those from licensed datasets (Henley, PitchBook, FINTRX,
> Altrata) with no free API. The Bloomberg-grade real-time streaming stack
> (Kafka/Flink/Neo4j, X firehose, licensed market/deal feeds) is out of scope
> without a data budget; everything here runs on free/keyless sources.

## Backend & persistence

The user's **My List** (bookmarks + high-priority flags, with a `note` column reserved for later) is
persisted server-side per the single-principal model — no auth.

API:

| Method | Route              | Purpose                                        |
| ------ | ------------------ | ---------------------------------------------- |
| GET    | `/api/health`      | Health check (used by Railway)                 |
| GET    | `/api/news`        | Live UAE-lens-scored news feed (LLM-enriched)  |
| GET    | `/api/economics`   | Real per-country GDP / growth / FDI overrides  |
| GET    | `/api/countries`   | Per-country signals / intelligence / agreements |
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
