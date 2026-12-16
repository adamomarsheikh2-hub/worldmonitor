# TradingView (stock charts) and market search

Researched and tested 2026-12-16. Code: `src/components/TradingViewChart.tsx`,
`src/components/MarketSearch.tsx`, `server/src/markets/{search,listings,exchanges,tv}.ts`.

## What is used

TradingView's free, documented **Advanced Chart** widget, loaded with its official embed script
(`s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js`). It is only a display: the app
reads no prices or other data out of it.

**Not used:** TradingView's symbol search. The endpoint its own site calls is undocumented, and the
policies forbid automated access without consent. The search works like this instead:

1. `listings.ts`: a short curated list (names, nicknames, home listing), plus currencies, metals, oil,
   crypto and indices in `search.ts`.
2. Yahoo Finance's search, the provider the app's quotes already come from. It has no official
   documentation or service promise. If it does not answer, the curated list still works and the
   search says so.
3. `EXCHANGE:SYMBOL` typed directly, e.g. `XETR:RHM`.

The company's home listing comes first, then the others, each with exchange and country.

## Auth, price, limits

No key, no account, free. No published rate limit: each visitor's browser loads the widget itself.

## Terms

- [Policies](https://www.tradingview.com/policies/): the attribution must stay as TradingView designed it
  (section 4); the data is for display only (section 3); no robots or scrapers without consent
  (section 12).
- [Widget FAQ](https://www.tradingview.com/widget-docs/faq/general/): widgets set no cookies. TradingView
  logs the embedding page's address, the widget type, the symbol and the visitor's IP address.

**Attribution in the app:** the TradingView logo stays visible in the chart, and the detail window has a
"View on TradingView" link. The sandbox stops the logo itself from opening a tab (see below).

## Data quality

[Data FAQ](https://www.tradingview.com/widget-docs/faq/data/): most exchanges are delayed or end of day
(the chart labels it), currencies and crypto are real time. The price in the window's header comes from
Yahoo, so the two can differ.

## Coverage of the free widget, tested 2026-12-16

Each exchange was opened with one or more symbols.

| Result | Exchanges |
|---|---|
| Works | XETR, FWB, SWB, MUN, DUS, HAN, HAM, TRADEGATE, EURONEXT, MIL, BME, SIX, OMXSTO, OMXCOP, OMXHEX, OSL, VIE, GPW, ATHEX, PSECZ, BET, BVB, TASE, KSE, EGX, CSEMA, SSE, SZSE, TPEX, BSE, ASX, IDX, NASDAQ, NYSE, AMEX, CBOE, OTC, TSX, BMFBOVESPA, BIVA, BCBA, FX, FX_IDC, OANDA, CRYPTO, BITSTAMP, TVC:GOLD, TVC:UKOIL |
| "Only available on TradingView" | LSE, TSE (Tokyo), HKEX, NSE, KRX, TWSE, SGX, MYX, SET, NZX, BIST, TADAWUL, ADX, DFM, QSE, BMV, JSE, TVC:DXY, SP:SPX |
| "Symbol doesn't exist" | BER:RHM, ADX:TAQA, TSXV:NFG |

`exchanges.ts` holds this as a flag per exchange. Where the widget has nothing, the app shows its own
1-year chart from Yahoo prices. Where Yahoo has no prices either (Abu Dhabi, e.g. ADNOC), it says so and
offers the TradingView link. If TradingView changes its coverage, retest and edit the flag.

## Isolation

The widget runs in an `<iframe sandbox>` without `allow-top-navigation`, so nothing in it can move the
page away, and without `allow-popups`, so it opens no tabs. It needs `allow-same-origin`: without it the
chart stays blank (tested). Because the frame is a `srcdoc`, that means TradingView's script is **not**
isolated from the app's own origin. That was already so when the script ran directly in the page.

## Reliability

No status page or service promise for widgets. If the script cannot load, the app's own chart is shown.
