# AIS (ship positions) providers

Researched 2026-12-14. Code: `server/src/layers/ships.ts`, `server/src/layers/openwaters.ts`.

**Why this doc exists:** aisstream.io's documentation says the service "will be deprecated and shut
down on December 31, 2026 (UTC)". It has also stopped issuing new keys. The ships layer and the
chokepoint traffic counts (`shipsNear()`) needed a replacement.

## In use

| Provider | Role | Key | Coverage |
|---|---|---|---|
| Fintraffic Digitraffic marine AIS | Baltic, always on | none | Finnish waters / northern Baltic, live |
| **Open Waters AIS** | **Primary for the 12 chokepoints** | none (`OPENWATERS_AIS_TOKEN` optional) | Worldwide terrestrial via AISHub (~1–5 min behind), plus Norway and Finland live and volunteer receivers |
| aisstream.io | Optional, until 2026-12-31 | `AISSTREAM_API_KEY` | Global live, ends 2026-12-31. Code no longer starts it from 2027-01-01 UTC. |

### Open Waters AIS (chosen replacement)

- **What it is:** An open-source AIS aggregator (aiscast, AGPL-3.0) run by Open Waters
  (https://openwaters.io/ais/). It relays:
  - Kystverket and BarentsWatch (Norway)
  - Digitraffic (Finland)
  - volunteer receivers
  - AISHub (worldwide terrestrial)
  - aisstream.io, until its shutdown
- **Availability:** Verified 2026-12-14:
  - `https://ais.openwaters.io/v1/stats` showed every upstream current.
  - The AISHub delay was p50 ≈ 100 s and p99 ≈ 340 s.
  - A test fetch returned vessels at 10 of the 12 chokepoints (see Coverage).
  - Status page: https://status.openwaters.io.
- **API used:** `GET https://ais.openwaters.io/v1/vessels?bbox=minLat,minLon,maxLat,maxLon&max_age=30m`.
  - The response is a GeoJSON FeatureCollection with an `attribution` object. Its properties include `mmsi`, `name`,
    `type`, `cog`, `sog`, `destination`, `seen`, `source` and `kind`.
  - We keep only `kind: "vessel"`, so base stations and aids to navigation are dropped.
  - We poll one 5° × 7° box (35 sq°) per chokepoint: 12 requests 4 s apart, every 4 minutes.
  - We do not use the WebSocket (`/v1/stream`). The anonymous area cap is 100 sq° per stream and 2 streams per
    address, which is too small for 12 chokepoints.
- **Authentication:**
  - None is needed for `/v1/vessels`.
  - An optional free personal token can be sent as `Authorization: Bearer`. The code reads it from
    `OPENWATERS_AIS_TOKEN`. Tokens are made in the browser at https://openwaters.io/ais/token/ (no account).
  - We never create one. The owner sets it if wanted.
- **Rate limits** (https://openwaters.io/api/ais/#limits):

  | | Anonymous | Personal token |
  |---|---|---|
  | Area per query | 100 sq° | 400 sq° |
  | Area/list queries per minute | 20 | 60 |

  - Every address is limited to 120 HTTP requests per minute.
  - Going over returns `429` with `Retry-After`. The poller stops the pass and waits at least that long.
  - Our load is at most 15 queries per minute during a pass and about 3 per minute on average.
- **User-Agent:** Required (https://openwaters.io/api/user-agent/): `app/version (URL or email)`.
  - Enforcement on `ais.openwaters.io` starts in 2027.
  - We send `worldmonitor/1.0 (<contact>)`. The contact is taken from `AIS_CONTACT`, or else from
    `https://$RAILWAY_PUBLIC_DOMAIN`, which Railway sets automatically.
- **Usage terms** (https://openwaters.io/ais/pricing/):
  - Free personal access is for "hobby projects, students, and non-commercial research".
  - A free, ad-free open-source app whose donations cover only hosting also qualifies.
  - Ad-supported, commercial or members-only sites must contact hello@openwaters.io or buy a plan: Fleet $49,
    Region $99 (2,500 sq°) or World $199/month.
  - **Owner action:** if worldmonitor is commercial, contact Open Waters or buy a plan. Region is enough for the
    12 boxes, at 420 sq°.
- **Attribution and licences per upstream** (https://openwaters.io/ais/faq/license/):
  - Open Waters AIS: credit "Open Waters AIS (https://openwaters.io/ais/)".
  - AISHub: credit "AISHub contributors" (https://www.aishub.net). Credited displays are allowed.
    **From 2027-01-01, passing raw positions to others is prohibited.** Our `/api/layers/ships` JSON exists only to
    draw the map, which is a display use. It should not be offered as a data feed or export.
  - Kystverket: "Contains data under the Norwegian Licence for Open Government Data (NLOD) 2.0".
    BarentsWatch: credit BarentsWatch and the Norwegian Coastal Administration.
  - Digitraffic: Fintraffic / digitraffic.fi, CC BY 4.0.
  - Volunteer receivers: individual receptions are CC0. The aggregate is under ODbL 1.0, and its notice starts
    "Contains information from the Open Waters AIS volunteer database". Publicly using a derivative database may
    require offering it under ODbL.
  - The app shows these credits in the Layers panel next to the ships layer (`layer.ships.src`).
- **Reliability:**
  - It is a small operator, so it has no SLA.
  - AISHub data is about 1–5 minutes behind.
  - After 2026-12-31 the aisstream share of Open Waters' data disappears too. On 2026-12-14 that share was large
    in some places: Panama 236 of 397 vessels, Suez 93/136, Dover 2,811/6,075 and Danish Straits 1,336/2,346.
    Counts there will drop unless Open Waters gains other sources.
  - Failures degrade gracefully. `sources.openwaters` becomes `error`, `partial` or `stale` (no good pass in
    15 min), and `global` turns false, so the UI shows the Baltic-only note.

#### Coverage per chokepoint (test fetch 2026-12-14, vessels seen in the last 30 min)

| Chokepoint | Vessels | Main sources |
|---|---:|---|
| Hormuz | 309 | AISHub |
| Bab el-Mandeb | **0** | none (no terrestrial receivers) |
| Suez | 136 | aisstream, AISHub |
| Malacca | 1,567 | volunteer, AISHub |
| Taiwan Strait | 1,025 | AISHub |
| Bosporus | 540 | AISHub, volunteer |
| Kerch | **0** | none (war zone, no receivers) |
| Panama | 397 | aisstream, AISHub |
| Gibraltar | 535 | AISHub, aisstream |
| Dover | 6,075 | aisstream, AISHub, volunteer |
| Danish Straits | 2,346 | aisstream, AISHub, volunteer, BarentsWatch |
| Good Hope | 220 | AISHub, aisstream, volunteer |

Only satellite AIS (paid: Kpler/Spire, VesselFinder satellite credits) would cover Bab el-Mandeb and
Kerch. Ships there also often switch AIS off.

### Fintraffic Digitraffic (unchanged)

- **API:** `https://meri.digitraffic.fi/api/ais/v1/locations` and `/vessels`. There is also MQTT/WSS push.
- **Access:** keyless. We send the `Digitraffic-User` header, as Fintraffic asks.
- **Licence:** CC BY 4.0. Credit Fintraffic / digitraffic.fi.
- **Coverage:** Finnish waters and the northern Baltic only.
- **Polling:** every 3 min.

## Options considered

| Provider | Coverage | Key | Terms | Limits | Verdict |
|---|---|---|---|---|---|
| **Open Waters AIS** | Worldwide terrestrial via AISHub plus Nordic live | none (optional token) | Free personal / non-commercial; paid from $49/mo; per-source attribution | anon 100 sq°/query, 20 queries/min | **Chosen**: keyless, worldwide, running, documented |
| AISHub direct | Worldwide terrestrial | Only for members who run a receiver (thresholds: ≥10 vessels, 90% uptime) | Free to contributors; no raw redistribution from 2027 | 1 request/min | Not possible without hardware. Its data reaches us through Open Waters anyway. |
| Digitraffic (Finland) | Finnish/Baltic | none | CC BY 4.0 | fair use | Already used |
| Kystverket open AIS (TCP NMEA `153.44.253.27:5631`) | Norwegian coast and EEZ | none | NLOD 2.0 | — | Regional and raw NMEA; Open Waters already relays it |
| BarentsWatch AIS | Norway | Free OAuth client registration | NLOD + BW terms | — | Regional, needs registration; relayed by Open Waters |
| Danish Maritime Authority | Danish waters | none | Open | — | Historical daily files only, not live |
| EuRIS | EU inland waterways | none | Attribution | — | Anonymised (no MMSI or name), inland only |
| Global Fishing Watch | Global | Token (registration) | Non-commercial only | per GFW licence | Not a live position feed; fishing-focused |
| Datalastic | Global | Paid key | Bans public-facing apps | Credits, €199+/mo | Excluded by its terms |
| VesselFinder | Global incl. satellite | Paid credits | Bans competing services; display only where the order allows | €330 per 10k credits | Costly per position |
| MyShipTracking | Global | Paid | Public or third-party use prohibited | from €90/mo | Excluded by its terms |
| Kpler (MarineTraffic, Spire, FleetMon) | Global terrestrial and satellite | Enterprise contract | No redistribution | Sales | Enterprise only |
| aisstream.io | Global live | Key (no new keys issued) | No published reuse terms | 3 connections | Shuts down 2026-12-31 |

### Second search for free sources (2026-12-14)

Goal: fill Bab el-Mandeb, Kerch and the Red Sea at no cost. Rechecked Open Waters the same day with
`max_age=6h` and a wider box (11–22° N, 36–44° E): it still returned **0 vessels** in the Red Sea, at
Bab el-Mandeb and at Kerch. Nothing was added to the code. No free source gives live positions there.

| Source | Coverage | Free? / Key | Terms and limits | Verdict |
|---|---|---|---|---|
| **IMF PortWatch** daily chokepoint transits (ArcGIS FeatureServer `services9.arcgis.com/weJ1QsnbMYJlCHdG/.../Daily_Chokepoints_Data/FeatureServer/0`) | 28 chokepoints, including Bab el-Mandeb, Hormuz and Bosporus. Kerch Strait is not confirmed, because the list could not be fetched through the 429s. Built from **satellite AIS** (Spire, via the UN Global Platform) plus FleetMon terrestrial data | Free, keyless | Credit "Sources: UN Global Platform; IMF PortWatch (portwatch.imf.org)". IMF data terms allow reuse with attribution; **commercial reuse needs permission** from copyright@imf.org. Up to 1,000 records per query | **Best candidate for the empty chokepoints, not implemented.** It gives daily transit counts, not positions, and the latest day was 2026-12-06 (about 1 week behind). The shared ArcGIS quota (6,000 units/min across all users) returned `429` on 11 of 12 tries over about 10 minutes. It would need a poll every 6–12 h with retries and a new "daily transits" row in the chokepoint panel. |
| Global Fishing Watch 4Wings `public-global-presence:latest` | Global. All AIS vessel types, including satellite, hourly presence gridded | Free token (registration) | Non-commercial; GFW attribution | Data runs up to **96 h** before now and is gridded, with no live positions. Could show presence at Bab el-Mandeb or Kerch from 4 days ago. Not implemented. |
| VesselAPI (vesselapi.com) | Not stated | Free tier with key (email registration): 150 calls/month | Showing the data to the public needs their consent; no raw republishing | Far too few calls to cover the chokepoints |
| Marinesia (marinesia.com) | Not stated | Free key: 1 request/hour, at most 5 vessels per area search | ToS not reviewed | Useless at this quota |
| aprs.fi API | Volunteer AIS | Free key | Lookup by name or callsign only (no area queries); no background polling or pre-caching; credit and link | Terms rule out our use |
| aiscatcher.org community hub | Volunteer receivers | Only by sharing your own receiver feed | — | No public API |
| NOAA MarineCadastre / AccessAIS | US waters | Free, keyless | Public domain | Historical only. The site says it has no live feed. |
| EMODnet Human Activities vessel density (WMS `ows.emodnet-humanactivities.eu/wms`, `vesseldensity_*`) | EU seas only | Free, keyless | CC BY | Monthly grids, refreshed once a year. Does not cover any of our gaps. |
| US Coast Guard NAIS / Canadian CCG | National | Government users only | — | No public live feed |
| Satellite AIS research or free tiers (Spire, Kpler, exactEarth) | Global | None found | — | Contract only |

**Honest gap:** Bab el-Mandeb, the southern Red Sea and Kerch have no free terrestrial AIS. The only
free view there is delayed and aggregated: PortWatch daily counts (about 1 week behind) or GFW presence
(4 days behind, needs a token). Live positions there need paid satellite AIS. Many ships in both areas
also switch AIS off or are spoofed.

Sources: https://portwatch.imf.org, https://services9.arcgis.com/weJ1QsnbMYJlCHdG/ArcGIS/rest/services/Daily_Chokepoints_Data/FeatureServer/info/metadata,
https://www.imf.org/en/About/copyright-and-terms, https://globalfishingwatch.org/platform-update/global-ais-vessel-presence-dataset/,
https://vesselapi.com/pricing, https://marinesia.com/pricing, https://aprs.fi/page/api, https://aiscatcher.org,
https://marinecadastre.gov/ais, https://emodnet.ec.europa.eu.

Sources: https://openwaters.io/ais/alternatives/aisstream/, https://openwaters.io/api/ais/,
https://openwaters.io/ais/pricing/, https://openwaters.io/ais/faq/license/, https://www.aishub.net/api,
https://globalfishingwatch.org/our-apis/documentation, https://aisstream.io/.

## Environment variables

| Variable | Needed? | Effect |
|---|---|---|
| `OPENWATERS_AIS_TOKEN` | optional | Raises Open Waters limits (400 sq°, 60 queries/min). Not needed at the current load. |
| `AIS_CONTACT` | recommended | URL or email used in the User-Agent. Falls back to `https://$RAILWAY_PUBLIC_DOMAIN`. |
| `AISSTREAM_API_KEY` | optional, until 2026-12-31 | Live aisstream stream. Can be removed after the shutdown. |
