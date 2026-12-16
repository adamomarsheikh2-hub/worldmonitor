# News sources

Checked 2026-12-16 from a desktop connection, not from Railway. Code: `server/src/world/newsSources.ts` (the tier list),
`server/src/providers/rss.ts`, `server/src/world/telegram.ts`, `server/src/providers/googleNews.ts`.

## How news gets in

| Way in | What | Polled | Key | Cost |
|---|---|---|---|---|
| Publisher RSS | 17 official feeds, direct links | every 10 min | none | free |
| Google News RSS search | one search per country, 197 countries; about every listed outlet below without its own feed | every 45 min, at most 4 at once and 2.5 a second | none | free |
| Telegram | 18 public channels, read from the public preview page `t.me/s/<channel>` | every 4 min, 1.5 s between channels | none | free |

GDELT is **not** a news source here (see the end).

## The tiers

The tier decides which outlet's headline leads a story, how much of the feed one outlet may fill, and what counts as
confirmation for "breaking". It never changes a country's threat score.

| Tier | Meaning | Largest share of the feed per outlet | Confirms "breaking" |
|---|---|---|---|
| 1 | Wires, public broadcasters, the UN | 10 % | yes |
| 2 | Established national and international outlets | 8 % | yes |
| 3 | Specialist, regional and open-source (OSINT); outlets not on the list | 6 % | only with a tier 1-2 outlet |
| 4 | State media, government channels, aggregators, reposts | 4 % | never |

All state media together fill at most 12 % of the feed, all Telegram channels together about 40 %. These limits rise by half
(not the state limit) only when there are too few different sources to fill the list. An outlet's site, feed and Telegram
channel share one limit. A search in the feed shows every match without limits.

## The list, in order of priority

"Search" means: only when the Google News country search returns it.

| Source | Country | Tier | How we get it | Who runs it / slant |
|---|---|---|---|---|
| Reuters | UK | 1 | Search | |
| Associated Press | USA | 1 | Search | |
| AFP | France | 1 | Search | |
| dpa | Germany | 1 | Search | |
| BBC News | UK | 1 | RSS, search | UK public broadcaster |
| DW | Germany | 1 | RSS, search | German public broadcaster |
| France 24 / RFI | France | 1 | RSS (both), Telegram (France 24), search | French public broadcaster |
| CBC News | Canada | 1 | RSS, search | Canadian public broadcaster |
| ABC (Australia) | Australia | 1 | Search | Australian public broadcaster |
| NPR / PBS | USA | 1 | Search | US public broadcaster |
| NHK / Kyodo | Japan | 1 | Search | Japanese public broadcaster / wire |
| UN News | UN | 1 | RSS, search | United Nations |
| Al Jazeera | Qatar | 2 | RSS, Telegram, search | Funded by the state of Qatar |
| The Guardian | UK | 2 | RSS, search | Centre-left newspaper |
| Financial Times / The Economist | UK | 2 | Search | |
| The Independent / The Times / The Telegraph / Sky News | UK | 2 | Search | |
| The New York Times / The Washington Post / WSJ | USA | 2 | Search | |
| Bloomberg / CNBC | USA | 2 | Search | |
| CNN / CBS / NBC / ABC News / Axios / Politico | USA | 2 | Search | |
| Le Monde | France | 2 | Search | |
| Euronews | France | 2 | RSS, search | Pan-European, privately owned |
| South China Morning Post | Hong Kong | 2 | Search | Owned by Alibaba |
| Yonhap | South Korea | 2 | RSS, search | Wire, partly state-funded |
| Nikkei / The Japan Times | Japan | 2 | Search | |
| CNA / The Straits Times | Singapore | 2 | Search | Ties to the government |
| The Hindu / Indian Express / Times of India / Hindustan Times / NDTV | India | 2 | Search | |
| Dawn | Pakistan | 2 | Search | |
| Kyiv Independent | Ukraine | 2 | RSS, Telegram, search | Independent Ukrainian outlet |
| Meduza | Russia (in exile) | 2 | RSS, search | Independent |
| The Moscow Times | Russia (in exile) | 2 | RSS, search | Independent |
| Haaretz / The Times of Israel / The Jerusalem Post / Ynet | Israel | 2 | Search | Israeli outlets |
| Premium Times | Nigeria | 2 | RSS, search | Investigative outlet |
| Buenos Aires Times | Argentina | 2 | RSS, search | English weekly of Perfil |
| MercoPress | Uruguay | 2 | RSS, search | South Atlantic news agency |
| RFE/RL | USA | 2 | Search | Funded by the US government |
| Middle East Eye | UK | 3 | RSS, search | London-based; critics say Qatar-linked |
| Regional and specialist: The New Humanitarian, Crisis Group, The Defense Post, USNI News, InSight Crime, Balkan Insight, The Diplomat, The Irrawaddy, Sudan Tribune, Garowe, Hiiraan, Eye Radio, OC Media, JAMnews, The Kathmandu Post, Morocco World News | various | 3 | Search | |
| Liveuamap | unknown | 3 | Telegram | Event map drawn from social media, started in Ukraine |
| AMK Mapping | unknown | 3 | Telegram | Individual front-line mapper |
| WarTranslated | Estonia | 3 | Telegram | Volunteer translations, pro-Ukrainian |
| Clash Report | unknown | 3 | Telegram | Anonymous aggregator, about 148 posts a day |
| Insider Paper | unknown | 3 | Telegram | Aggregator of wire headlines |
| War Monitors | unknown | 3 | Telegram | Anonymous aggregator; carries gambling ads (filtered) |
| Middle East Spectator | unknown | 3 | Telegram | Anonymous, sympathetic to Iran and its allies |
| Military Summary | unknown | 3 | Telegram | Anonymous, leans to the Russian side |
| Abu Ali Express | Israel | 3 | Telegram | Its owner advised the Israeli army |
| Quds News Network | Palestine | 3 | Telegram | Pro-Palestinian; critics say Hamas-linked |
| The Cradle | Lebanon | 3 | Telegram | Sympathetic to Iran and Hezbollah |
| allAfrica | Africa | 4 | Telegram, search | Reposts African outlets and press releases |
| Press TV | Iran | 4 | Telegram, search | Iranian **state** media |
| TASS | Russia | 4 | Telegram (English), search | Russian **state** agency |
| UNITED24 Media | Ukraine | 4 | Telegram | Ukrainian **government** platform |
| Tasnim, Mehr, IRNA, Fars / RIA, Sputnik, RT / Xinhua, CGTN, China Daily, Global Times / Anadolu, TRT / other government agencies and press offices | various | 4 | Search | **State** media |

## RSS feeds: addresses and terms

All are keyless and publish no rate limit. We show the headline and a short summary, name the publisher and link to the original.

| Feed | Address | Terms, as read |
|---|---|---|
| BBC World | `https://feeds.bbci.co.uk/news/world/rss.xml` | Adding the feed to a website is allowed; BBC terms restrict use of its metadata and AI training |
| Al Jazeera | `https://www.aljazeera.com/xml/rss/all.xml` | Added earlier; not re-read |
| UN News | `https://news.un.org/feed/subscribe/en/news/all/rss.xml` | Added earlier; not re-read |
| DW World | `https://rss.dw.com/rdf/rss-en-world` | Added earlier; not re-read |
| The Guardian World | `https://www.theguardian.com/world/rss` | Personal, non-commercial use |
| CBC World | `https://www.cbc.ca/webfeed/rss/rss-world` | Explicitly allows integrating the feed |
| France 24 | `https://www.france24.com/en/rss` | Nothing found that forbids it |
| RFI | `https://www.rfi.fr/en/rss` | Nothing found that forbids it |
| Euronews | `https://www.euronews.com/rss?level=theme&name=news` | Nothing found that forbids it |
| Yonhap | `https://en.yna.co.kr/RSS/news.xml` | Nothing found that forbids it |
| Kyiv Independent | `https://kyivindependent.com/news-archive/rss/` | Nothing found that forbids it |
| Meduza | `https://meduza.io/rss/en/all` | Nothing found that forbids it |
| The Moscow Times | `https://www.themoscowtimes.com/rss/news` | Nothing found that forbids it |
| Middle East Eye | `https://www.middleeasteye.net/rss` | Nothing found that forbids it |
| Premium Times | `https://www.premiumtimesng.com/feed` | Nothing found that forbids it |
| Buenos Aires Times | `https://www.batimes.com.ar/feed` | Nothing found that forbids it; much sport, which is filtered |
| MercoPress | `https://en.mercopress.com/rss/` | Nothing found that forbids it; unreliable (2 of 4 requests could not connect) |

**If the site ever becomes commercial, the Guardian feed needs permission first.**

Left out:

- NPR, The New York Times, Balkan Insight, South China Morning Post: personal use only or no AI use. The Hindu: forbids automated use.
  The Straits Times: forbids showing or linking without permission.
- Sudan Tribune (403), ReliefWeb (406), Dawn, The Irrawaddy, The Times of Israel, The Diplomat, ABC Australia
  (terms or help pages 403): they refuse automated access, so we stopped there.
- RFE/RL (empty feed), NHK (old items).

## Telegram

Only public preview pages are read. Posts are opinion and claims as much as news: every post carries its channel's note.
Signatures and "follow us" lines are cut off, adverts are skipped. A channel keeps its newest 120 posts in memory.

Axonia speaks of about 30 channels but does not publish the list. Its public pages showed five: Quds News Network (added),
TASS (its English channel added), and UNIAN, RIA Novosti, Operativno ZSU and DeepState, which post in Russian or Ukrainian
only. Our country and category rules read English, so those are not used; UNITED24 Media, Kyiv Independent, WarTranslated
and AMK Mapping cover the same war in English.

Removed: Bellingcat (silent since 2024), The Guardian's channel (about 2 posts a day; its feed has more).
Rejected: Intel Slava (casino ads), Rybar, and unofficial or dead channels in the names of BBC, AP, The New York Times,
The Times of Israel and CGTN.

## GDELT: not a news fallback

- **What it is used for:** only the "macro stability" part of the wealth-flight index (WFVI), as the tone of coverage for
  15 countries, and its row in the health list. It supplies no headlines and does not touch the threat score.
- **Why it fails:** its search API answers HTTP 429 "Please limit requests to one every 5 seconds" even when asked once every
  15-27 seconds (4 of 4 requests from a desktop connection, each after 11-13 s). Our pace is therefore not the cause.
  Railway shares its addresses with other customers, so it is probably treated the same or worse; that was not tested.
- **Now:** the reason is kept in `/api/status` (`gdelt.error`), and after 3 refusals in a row we stop asking for 3 hours. WFVI
  uses its structural baseline meanwhile, as before.
- **As a fallback for news:** not recommended. The free files that do work (`data.gdeltproject.org/gdeltv2/lastupdate.txt`,
  every 15 minutes) hold coded events and links but no headlines, and the coding is noisy. 17 publisher feeds, independent of
  Google News, are the better fallback.
