# AIS (ship positions) providers

Researched 2026-12-14. Code: `server/src/layers/ships.ts`, `server/src/layers/openwaters.ts`,
`server/src/layers/zones.ts`.

## What the ships layer shows (since 2026-12-15)

The user does not want every merchant ship as a dot. `/api/layers/ships` now returns only:

1. **Military and government vessels worldwide.**
   - AIS ship type **35** ("military operations") is always shown.
   - A name containing the word **WARSHIP** is also counted as military. Some navies broadcast type 0 or
     90 with names like "WARSHIP 90" (a US ship off San Diego, 2026-12-15). One REST name search,
     `q=WARSHIP`, runs each area pass. Search answers at most 50 vessels and has no paging. When an answer is full, the
     pass asks once more for each "WARSHIP 0" … "WARSHIP 9". On 2026-12-15 there was 1 match heard in the last
     30 min and 5 in 24 h, far from the cap. "NAVY" is **not** used because it matches yachts such as "NAVY ROSE".
   - AIS type **55** ("law enforcement": coast guards, water police) is shown worldwide when the vessel is at
     least **30 m** long. Shorter ones are mostly harbour police and RIBs.
   - Type **51** (search and rescue) is **not** shown. On 2026-12-15 it was ~490 vessels, almost all lifeboats
     and fireboats.
   - Open Waters has no other navy marker. The tile fields are `type`, `flag` (from the MMSI), `length`,
     `class` and others; there is no owner or operator field.
2. **Every vessel inside a conflict or war-risk zone.** The list is in `server/src/layers/zones.ts`, the one
   place to edit it:
   - Persian Gulf and Hormuz, Red Sea and Gulf of Aden, Black Sea and Sea of Azov, Eastern Mediterranean
     (Israel, Gaza, Lebanon, Syria), Taiwan Strait: always shown.
   - Gulf of Guinea, off Libya, off Venezuela: shown only while the zone's live risk is at least 40
     ("Elevated").
   - A zone's risk is the highest threat score among its countries and those of its linked chokepoints,
     computed the same way as the chokepoints' risk. The panel lists each zone with its ship count.

Everything else is still fetched where needed (the chokepoint boxes feed `shipsNear()` traffic counts)
but is filtered out in `shipsLayer()`.

**Why this doc exists:** aisstream.io's documentation says the service "will be deprecated and shut
down on December 31, 2026 (UTC)". It has also stopped issuing new keys. The ships layer and the
chokepoint traffic counts (`shipsNear()`) needed a replacement.

### Vessels in port are hidden (2026-12-15)

Of 2,086 vessels shown, 703 lay on the land side of the Natural Earth 1:10m
coastline, and 670 of those were stopped: berthed in docks too small for the
map. `server/src/layers/landmask.ts` finds them and `ships.ts` (`inPort`) leaves
them out of the layer:

- a vessel under 0.5 kn (or sending no speed) on land is in port;
- a position read from a vector tile must be 0.5 km inside the coast, because
  tiles snap positions by up to ~450 m;
- military vessels are only left out more than 5 km inland;
- vessels at anchor offshore, or moving on rivers and canals, stay.

`counts.inPort` in `/api/layers/ships` is the number left out, shown in the
Layers panel. Chokepoint traffic counts still include these vessels.

Map data: `server/src/data/land-10m.json.gz` and `public/countries-50m.json`,
both from world-atlas 2.0.2 (Natural Earth, public domain). The 1:50m map has no
Bosporus, so ships in that strait are drawn over land.

## In use

| Provider | Role | Key | Coverage |
|---|---|---|---|
| Fintraffic Digitraffic marine AIS | Baltic, always on | none | Finnish waters / northern Baltic, live |
| **Open Waters AIS** | **Primary: 12 chokepoint boxes and the zone boxes (REST), plus a worldwide pass over its vessel tiles filtered to types 35 and 55** | none (`OPENWATERS_AIS_TOKEN` optional) | Worldwide terrestrial via AISHub (~1–5 min behind), plus Norway and Finland live and volunteer receivers |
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

### Worldwide pass over Open Waters vessel tiles (added 2026-12-15, filtered later that day)

**Current setup:** the tiles take the same `type` filter as `/v1/vessels`. The pass asks for
`?type=35,55`, starting from the 64 z3 tiles and splitting a tile into four when it holds 40 or more
vessels, down to z8. Measured 2026-12-15: 172 tiles, 0.4 MB and 417 vessels heard in the last 30 min
per pass, in 53 s, instead of about 1,450 tiles, 25 MB and 7–8 min. The schedule is unchanged: every 5 min while the layer is watched,
otherwise every 30 min. The history below describes the unfiltered pass it replaced.

Why: the ships layer showed only the 12 chokepoint boxes plus the Baltic, about 14,100 ships on the live
site. A comparable dashboard (axonia.us) says its ships come from "AISStream.io — ~30–40k vessels tracked
at any time worldwide". That feed ends on 2026-12-31. Open Waters' `/v1/stats` reported about 49,400
active vessels on 2026-12-15, so its data covers the gap.

- **Endpoint:** `GET https://ais.openwaters.io/v1/vessels/tiles/{z}/{x}/{y}`, Mapbox Vector Tiles. The
  layer is `vessels` with fields `mmsi`, `kind`, `name`, `type`, `cog`, `sog`, `heading`, `hdg`, `age_s`, `source`
  and others; see `/v1/vessels/tiles.json`. It is decoded by `server/src/layers/mvt.ts`; there is no
  new dependency.
- **Heading fields:** `heading` is the true heading and is only present when the ship sends one. `hdg` is
  `heading`, or else course over ground, even for a stopped ship. On tile 6/32/21 (2026-12-15), 410 of 816
  vessels had both, always equal, and 241 had only `hdg`, always equal to `cog`. We read `heading`; the
  map falls back to course over ground only while the ship moves at 0.5 kn or more.
- **Limits:** vessel tiles have their own budget of **600 requests/min per address**, separate from the
  120/min HTTP limit and the 20/min area-query limit. The chokepoint REST queries are unaffected. Tiles
  are rebuilt at most every 10 s (`Cache-Control: max-age=10`), and the API docs show map clients
  reloading them on a timer.
- **Thinning:** low-zoom tiles are thinned where ships are dense. For example, the z6 tile over the
  Channel and the Low Countries held 654 vessels, while a REST query of the same area returned 6,213.
  The pass starts with the 64 z3 tiles. Any tile with ≥ 200 vessels is replaced by its four children,
  down to z11.
- **Measured on 2026-12-15 from home:**

  | Split / max zoom | Tiles | Data | Vessels heard ≤ 30 min | Time at 4 req/s |
  |---|---:|---:|---:|---:|
  | 300 / z10 | 588 | 13.5 MB | 25,098 | 189 s |
  | **200 / z11 (used)** | 1,444 | 24.6 MB | 33,466 | 461 s |

  With fixes up to 1 h: 34,304. Up to 6 h: 36,767. Including stationary vessels last heard up to 7 days
  ago: 56,432. We keep fixes up to 30 min old, the same rule as `max_age=30m` on the area queries.
- **Our load:**
  - One tile every 250 ms, at most 240 per minute (40% of the cap). A pass takes about 6–8 min.
  - While someone has requested `/api/layers/ships` in the last 15 min, a new pass starts every 5 min,
    or as soon as the previous one ends.
  - Otherwise it runs every 30 min. That is about 48 passes, ~1.2 GB and ~70,000 tiles per day.
  - On 429 the pass stops and waits Retry-After (at least 60 s).
- **Merge:** by MMSI with the chokepoint REST results, Digitraffic and aisstream. The fresher fix wins.
  A ship is dropped when no source has sent it for 45 min, or when its fix is over 75 min old.
- **Terms:** the same as the REST API, including the per-upstream attribution above. The volunteer
  database's ODbL notice ("Contains information from the Open Waters AIS volunteer database") is now in
  the layer's source line. Free use is non-commercial only; see Usage terms above.
- **Coverage limits:** terrestrial AIS only, so coasts and busy seas. There are no ships on the open
  ocean, in the Red Sea or Bab el-Mandeb, or at Kerch.

### Third search for national live feeds (2026-12-15)

| Source | Coverage | Key | Verdict |
|---|---|---|---|
| Kystverket open AIS, TCP NMEA `153.44.253.27:5631` | Norway | none (NLOD 2.0) | Not added. Raw NMEA needs an AIVDM decoder and a permanent TCP connection. Open Waters already relays it: `barentswatch` was 3,811 vessels on 2026-12-15, live with a 2 s p99 delay. |
| BarentsWatch AIS API | Norway | free OAuth client registration | Not added. Needs registration, and Open Waters already relays it. |
| Danish Maritime Authority (`web.ais.dk`) | Denmark | none | Daily historical CSV files only, no live API. Rejected. |
| Digitraffic (Finland) | Baltic | none | Already used. |
| AISHub | Worldwide | receiver required | Already reaches us through Open Waters. |
| US, Canadian and German coast guard feeds | National | government users only | No public live feed. |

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
