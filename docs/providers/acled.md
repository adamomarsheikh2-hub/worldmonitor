# ACLED (political-violence fatalities)

Added 2026-12-16. Code: `server/src/scoring/acled.ts`, used in `server/src/scoring/scorer.ts` (structural part).

## What and why

UCDP, the score's main source for verified violence, records gang and cartel violence only partly. Haiti in 2026:

| Quarter | UCDP | ACLED | UN (BINUH) killed |
|---|---|---|---|
| Q1 | 159 | 955 | 1,642 |
| Q2 | 192 | 934 | 1,408 |
| Q3 | 177 | 796 | 1,167 |

The scorer takes, per country, the **larger** of UCDP's and ACLED's deaths per month over the latest three months, never the
sum (both count many of the same events). ACLED is used only from 10 deaths a month: below that, single incidents would move a
quiet country by several points on the log scale. The UCDP war floor stays UCDP-only. The score breakdown names the source used.

## Access

- File: ACLED's weekly aggregate "Number of political violence events and fatalities by country-month-year" on the UN's
  Humanitarian Data Exchange, dataset `political-violence-events-and-fatalities`. The current file is found through the HDX API
  (`/api/3/action/package_show`), about 43 MB of .xlsx, updated weekly (data to the "as-of" date in its name).
- No account or key. HDX answers 406 to some custom User-Agent strings; the default one is sent.
- Read once every 3 days (cached in the KV store), streamed: about 8 s and 160 MB peak memory locally. Only the last 15 months
  are kept. Figures older than 75 days are not used.

## Terms (read 2026-12-16)

- HDX licence: "Other", pointing to ACLED's terms (https://acleddata.com/terms-of-use/).
- ACLED's EULA licenses content "for non-commercial purposes"; commercial entities need a corporate licence. Published
  derivatives must be "transformative", not a re-publication of the data. Automated access is allowed only through ACLED's
  designated API; the HDX file's own terms sheet says crawling is allowed within robots.txt, scraping is not.
- **Use here:** the site is private and non-commercial (owner's decision, 2026-12-16). Only a derived score and three-month
  totals are shown, with attribution. If the site ever becomes public or commercial, ask ACLED first
  (https://acleddata.com/contact/) or register for the API.

## Attribution

"ACLED, Armed Conflict Location & Event Data, www.acleddata.com", with the months used, shown in the score breakdown line.

## Reliability

HDX has no service promise. A failed download keeps the last table; without one the score falls back to UCDP alone.
