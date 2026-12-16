# GDELT (macro-stability reading for the wealth-flight index)

Updated 2026-12-16. Code: `server/src/providers/gdeltEvents.ts`, read in `server/src/ingest.ts` (GDELT lane), used by
`server/src/lib/wfvi.ts` (`computeMacro`). Not a news source and not part of the threat score.

## Access

- GDELT 2.0 event files: every 15 minutes `http://data.gdeltproject.org/gdeltv2/lastupdate.txt` names the latest
  `<YYYYMMDDHHMMSS>.export.CSV.zip` (about 60 KB zipped, ~900 coded events). No key, account or published rate limit.
- On start the last 24 hours (96 files) are fetched one by one, 0.3 s apart (~35 s, under 100 MB); then one file every
  15 minutes. Files GDELT skipped (404) are left out.
- Replaces the DOC 2.0 API (`api.gdeltproject.org/api/v2/doc/doc`, mode tonechart), which answered HTTP 429 "Please limit
  requests to one every 5 seconds" even at one request every 15-27 s. `providers/gdelt.ts` keeps only the shared type.

## Reading

Per country where the event happened (ActionGeo_CountryCode, FIPS codes), over 24 hours:
- tone: the average of AvgTone weighted by NumArticles;
- conflict share: articles about CAMEO QuadClass 3 (verbal conflict) and 4 (material conflict) events.

Instability (0-100) = 50 - 6 x tone + 40 x (conflict share - 0.25), clamped. Fewer than 15 events in 24 hours give no reading,
and the WFVI uses its structural baseline as before. Machine-coded events are noisy: this is a coarse mood signal.

## Terms and attribution

GDELT data is free for any use, with a citation and a link to https://www.gdeltproject.org/ (GDELT Project terms of use).
Shown as "GDELT Project" in the source health list and the WFVI macro line.

## Reliability

No service promise. When files stop, readings age out after 24 hours and the WFVI falls back to its baseline.
