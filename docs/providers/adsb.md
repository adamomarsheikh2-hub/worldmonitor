# ADS-B (aircraft position) providers

Researched 2026-12-15. Code: `server/src/layers/aircraft.ts` (military aircraft),
`server/src/layers/adsbfi.ts` (shared adsb.fi request queue), `server/src/layers/flights.ts` (all flights,
**not started**, see below).

> **Status 2026-12-15 (later the same day): the "All flights" layer is switched off.** The user wants
> military aircraft only, not commercial traffic. `routes.ts` no longer calls `startFlights()` and no
> longer serves `/api/layers/flights`; the client has no `flights` layer, poll, card or legend entry.
> So the adsb.fi circle tiling (~3,300 requests/hour while watched, ~360/hour idle) and the OpenSky
> polling have stopped. adsb.fi is now asked only for `/v2/mil`, every 2 min (720/day), and adsb.lol
> `/v2/mil` every 4 min (360/day), as before.
> `flights.ts` is kept, unused and unimported, so the tiling can be brought back by restoring
> the route and `startFlights()` and the client layer. The sections below on tiling and OpenSky describe
> that dormant code.

**Why this doc exists:** the "All flights" layer used only OpenSky. OpenSky refuses anonymous requests
from cloud hosts such as Railway, so the layer was empty on the live site. A comparable dashboard
(axonia.us) says its aircraft come from "Five parallel ADS-B feeds: adsb.lol, adsb.fi, airplanes.live,
adsb.one, and OpenSky Network", "deduplicated by ICAO hex". We needed free, keyless sources that work
from a cloud server.

## In use

| Provider | Role | Key | Load from us |
|---|---|---|---|
| **adsb.fi open data** | Military (`/v2/mil`). (All flights via 250 nm circles: dormant.) | none | 720 req/day (every 2 min), through one queue |
| adsb.lol | Military (`/v2/mil`) | none (optional free key, not used) | 360 req/day (every 4 min) |
| OpenSky Network | Dormant: all flights, one global snapshot | `OPENSKY_CLIENT_ID` / `OPENSKY_CLIENT_SECRET` (free account), optional | none while the flights layer is off |

Every source is merged by ICAO 24-bit hex. When two sources have the same aircraft, the newer position
wins and empty fields (type, registration, country) are filled from the other. Positions are never
extrapolated. Aircraft on the ground are left out of "All flights".

### adsb.fi open data

- **What it is:** a Finnish community network of volunteer ADS-B/MLAT receivers. Docs:
  https://github.com/adsbfi/opendata. The responses follow the ADSBexchange v2 format.
- **Availability:** Verified 2026-12-15 from a residential connection: `/v2/mil` returned 256 aircraft and
  `/v3/lat/50/lon/10/dist/250` returned 724. It sits behind Cloudflare.
- **Endpoints used:**
  - `GET https://opendata.adsb.fi/api/v3/lat/{lat}/lon/{lon}/dist/250`, aircraft within 250 nm (the maximum).
    The v2 lat/lon/dist path is deprecated.
  - `GET https://opendata.adsb.fi/api/v2/mil`, aircraft flagged military.
  - `/v2/snapshot` (everything, twice a minute) is for people who feed a receiver only. We don't.
- **Authentication:** none.
- **Rate limits** (README, "Limits"):
  - Public endpoints: **1 request per second** per IP.
  - Requests answered with 400, 401, 403, 404 or 429 count toward a **temporary IP ban**.
  - Our code (`adsbfi.ts`) sends every adsb.fi request in the process through one queue, at least 1.1 s apart.
    After any error the queue stops: 429 waits Retry-After (at least 2 min, doubling on repeats up to 8×).
    Other errors wait 1, 2, 4 … up to 60 min. Nothing is retried in a tight loop.
- **Tiling (dormant since 2026-12-15):**
  - A hexagonal grid of 850 circles of 250 nm radius covers 56° S to 76° N without gaps.
  - Circles that answered with no aircraft are asked again only every 6th pass.
  - The first pass after a start asks North America, Europe/Middle East and East Asia first.
  - Aircraft that a circle no longer reports are removed when that circle is asked again. Anything not
    refreshed for 20 min is dropped.
  - **Demand gate:** while someone requested `/api/layers/flights` in the last 15 min, the scan runs at
    the full rate (one circle every ~1.1 s). Otherwise it waits 10 s between circles to keep load on the
    volunteer service low.
  - Budget at full rate: about 3,300 requests/hour. When idle: about 360/hour, plus `/v2/mil` every 2 min
    (720/day).
- **Usage terms** (README, "Terms"):
  - "adsb.fi open data is for personal, non-commercial use only. You may not license, sell, rent, or lease
    any part of the data or the service."
  - "You must cite adsb.fi and include a link to our home page."
  - "We reserve the right to suspend or terminate the service or access to it."
  - Commercial use or higher rates: contact adsb.fi.
  - **Owner action:** if worldmonitor is ever commercial (ads, paid tiers), contact adsb.fi first.
- **Attribution:** the Layers panel shows "Aircraft data: adsb.fi, adsb.lol" with links whenever the
  military aircraft layer is on (`layers.flightsCredit`). (The OpenSky credit and the flight card's
  `globe.adsb.fi` link went with the flights layer.)
- **Reliability:**
  - Volunteer service, no SLA.
  - Coverage is where volunteers have receivers: dense over Europe and North America, thinner over
    Africa, South America and the oceans.
  - **Cloud IP risk:** not yet tested from Railway. Cloudflare may challenge or block data-centre IP ranges,
    or another tenant on the same Railway egress IP may use up the 1 req/s. If adsb.fi fails, the queue
    pauses as above; adsb.lol still feeds the military layer. `/api/layers/aircraft` `sources.adsbfi`
    shows when adsb.fi last answered.

### adsb.lol

- **API:** https://api.adsb.lol/docs (OpenAPI at `/api/openapi.json`). `GET /v2/mil`. It also offers
  `/v2/point/{lat}/{lon}/{radius}`, `/v2/ladd`, `/v2/pia`, `/v2/type/…`, `/v2/sqk/…` and others.
- **Authentication:** none needed. An optional free key goes in `x-api-key`.
- **Rate limits:** **500 requests/day per IP** without a key, in a fixed 24 h window (header
  `x-ratelimit-limit: 500, 500;w=86400`). Ad-hoc keys get 1,000/day and feeder keys 7,200/day. Going over
  returns 429 with Retry-After.
- **Use:** `/v2/mil` every 4 min is 360/day. That leaves too little for tiling, so `/v2/point` is **not**
  used for all flights.
- **Licence:** ODbL 1.0. Credited in the Layers panel.

### OpenSky Network (optional, dormant with the flights layer)

- **API:** `GET https://opensky-network.org/api/states/all`, the global state vectors.
  Docs: https://openskynetwork.github.io/opensky-api/rest.html.
- **Authentication:**
  - OAuth2 client credentials from a free account (Account → API client).
  - Set `OPENSKY_CLIENT_ID` and `OPENSKY_CLIENT_SECRET` on the server. The owner adds them; the code never
    creates accounts.
  - Without them, anonymous requests are used. These work from home connections but are refused from
    cloud IPs. After 3 anonymous failures in a row the code tries only every 6 h.
- **Credits:**
  - Anonymous: 400/day. A free account: 4,000/day. Active feeders: 8,000/day.
  - A global `/states/all` costs 4 credits.
  - With an account we call it **every 2 min = 720 calls = 2,880 credits/day**, about 72% of the quota.
    That leaves room for restarts. The fastest the quota allows is about every 86 s.
  - Without an account: every 15 min = 96 calls = 384 credits/day.
  - On 429 the code waits `X-Rate-Limit-Retry-After-Seconds`, or 1 h if that header is missing.
- **Terms:** OpenSky data is free for research and non-commercial use. Commercial use needs a licence
  from OpenSky. Not re-verified 2026-12-15: the terms page refused automated fetching. Credited in the
  Layers panel.
- **Fields used:** icao24, callsign, origin country, time_position, lon, lat, geo/baro altitude, true
  track, on_ground. Positions older than 2 min in the snapshot are skipped.

## Options considered

| Provider | Coverage | Key | Terms and limits | Verdict |
|---|---|---|---|---|
| **adsb.fi open data** | Global community network | none | 1 req/s per IP; non-commercial; cite and link | **Chosen** for military; tiled all-flights code dormant |
| adsb.lol | Global community network | none / optional free key | 500/day anonymous; ODbL | Kept for military; quota too small for tiling |
| OpenSky Network | Global | Free account for cloud use | 4,000 credits/day (account) | Kept, optional, merged |
| airplanes.live (`api.airplanes.live/v2`) | Global community network | **Now required:** every request returned `{"message":"Missing or invalid API key"}` on 2026-12-15 | Docs page refuses automated fetching; non-commercial | Rejected: needs a key. We could not confirm one is free without signing up. |
| adsb.one | — | — | Returns an HTML page. Reportedly merged into airplanes.live in 2026. | Rejected: no longer an API |
| ADS-B Exchange | Global | Paid (RapidAPI / enterprise) | Paid | Rejected: paid |
| adsb.fi `/v2/snapshot` (whole world in one call) | Global | Feeders only (IP of a receiver) | 1 per 30 s | Not available without running a receiver |
| FlightRadar24, FlightAware AeroAPI, aviationstack | Global | Paid or tiny free tiers | Commercial terms | Rejected: paid |

## Environment variables

| Variable | Needed? | Effect |
|---|---|---|
| `OPENSKY_CLIENT_ID`, `OPENSKY_CLIENT_SECRET` | unused | Only read by the dormant `flights.ts`. Has no effect while the flights layer is off. |

## Map icons

Military aircraft are drawn as a small plane silhouette (`PLANE` in `src/lib/overlay.ts`) turned to the
reported track, corrected for where north points on the globe at that spot. An aircraft with no track
is a round mark, not a plane pointing north.
