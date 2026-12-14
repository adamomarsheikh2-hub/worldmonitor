// English / German UI strings. Country names come from the country index
// (nameDe); news headlines stay in their original language, while AI briefs
// and chat answers are generated in the selected language.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

export type Lang = 'en' | 'de';
const LS_LANG = 'wmLang';

const STRINGS = {
  // top bar
  'top.tagline': { en: 'World Monitor · Country Intelligence', de: 'Weltmonitor · Länderlage' },
  'top.search': { en: 'Find a country (Enter) or filter news…', de: 'Land suchen (Enter) oder News filtern…' },
  'top.terminal': { en: 'Terminal', de: 'Terminal' },
  'top.intel': { en: 'Intelligence', de: 'Lagebild' },
  'top.list': { en: 'My List', de: 'Merkliste' },
  'top.dark': { en: 'Dark', de: 'Dunkel' },
  'top.light': { en: 'Light', de: 'Hell' },
  'top.allRegions': { en: 'All Regions', de: 'Alle Regionen' },
  'region.Africa': { en: 'Africa', de: 'Afrika' },
  'region.Americas': { en: 'Americas', de: 'Amerika' },
  'region.Asia': { en: 'Asia', de: 'Asien' },
  'region.Europe': { en: 'Europe', de: 'Europa' },
  'region.Oceania': { en: 'Oceania', de: 'Ozeanien' },
  'region.Antarctic': { en: 'Antarctic', de: 'Antarktis' },
  // tension
  'tension.title': { en: 'World tension', de: 'Weltspannung' },
  'tension.sweeping': { en: 'Sweeping…', de: 'Wird erfasst…' },
  'tension.driving': { en: 'What is driving it', de: 'Was sie treibt' },
  'tension.scale': { en: 'Level 1 is calm, 5 is critical', de: 'Stufe 1 ruhig, 5 kritisch' },
  'tension.asOf': { en: 'as of', de: 'Stand' },
  'tension.foot': {
    en: 'A 0–100 read on how close the world is to wider conflict, from news coverage of {swept} of {total} countries. Refreshes every 45 minutes.',
    de: 'Ein Wert von 0–100, wie nah die Welt an einem größeren Konflikt ist – aus der Berichterstattung über {swept} von {total} Ländern. Aktualisierung alle 45 Minuten.',
  },
  'tension.Low': { en: 'Low', de: 'Niedrig' },
  'tension.Guarded': { en: 'Guarded', de: 'Erhöht' },
  'tension.Elevated': { en: 'Elevated', de: 'Angespannt' },
  'tension.High': { en: 'High', de: 'Hoch' },
  'tension.Critical': { en: 'Critical', de: 'Kritisch' },
  'tension.conflict': { en: 'Conflict load', de: 'Konfliktlast' },
  'tension.powers': { en: 'Great-power friction', de: 'Großmächte-Reibung' },
  'tension.breadth': { en: 'Breadth of instability', de: 'Breite der Instabilität' },
  // threat levels
  'lvl.Stable': { en: 'Stable', de: 'Stabil' },
  'lvl.Guarded': { en: 'Guarded', de: 'Erhöht' },
  'lvl.Elevated': { en: 'Elevated', de: 'Angespannt' },
  'lvl.High': { en: 'High', de: 'Hoch' },
  'lvl.Severe': { en: 'Severe', de: 'Schwer' },
  'legend.title': { en: 'Threat level · from live news', de: 'Bedrohungslage · aus Live-News' },
  'legend.Severe': { en: 'Active war / mass violence', de: 'Krieg / Massengewalt' },
  'legend.High': { en: 'Serious conflict or unrest', de: 'Schwerer Konflikt / Unruhen' },
  'legend.Elevated': { en: 'Notable instability', de: 'Deutliche Instabilität' },
  'legend.Guarded': { en: 'Some tension in coverage', de: 'Etwas Spannung' },
  'legend.Stable': { en: 'Calm', de: 'Ruhig' },
  // categories
  'cat.conflict': { en: 'Armed conflict', de: 'Bewaffneter Konflikt' },
  'cat.terror': { en: 'Terrorism', de: 'Terror' },
  'cat.unrest': { en: 'Civil unrest', de: 'Unruhen' },
  'cat.crisis': { en: 'Humanitarian', de: 'Humanitär' },
  'cat.escalation': { en: 'Escalation', de: 'Eskalation' },
  // globe
  'globe.hint': { en: 'Drag to rotate · Scroll / pinch to zoom · Click any country', de: 'Ziehen zum Drehen · Scrollen / Zoomen · Land anklicken' },
  'globe.open': { en: 'Click to open', de: 'Klicken zum Öffnen' },
  'globe.threat': { en: 'Threat', de: 'Bedrohung' },
  'globe.loading': { en: 'Loading the globe…', de: 'Globus wird geladen…' },
  // rail
  'rail.brief': { en: 'Daily brief', de: 'Tageslage' },
  'rail.hotspots': { en: 'Hotspots', de: 'Brennpunkte' },
  'rail.signals': { en: 'Live signals', de: 'Live-Meldungen' },
  'rail.business': { en: 'Business & markets', de: 'Wirtschaft & Märkte' },
  'rail.sweeping': { en: 'Sweeping the world’s news… first readings appear within a minute.', de: 'Weltweite Nachrichten werden erfasst… erste Werte in einer Minute.' },
  'rail.noStories': { en: 'No stories match the active filters.', de: 'Keine Meldungen passen zu den Filtern.' },
  'rail.read': { en: 'Read', de: 'Lesen' },
  // brief
  'brief.generating': { en: 'Writing the brief…', de: 'Lagebericht wird geschrieben…' },
  'brief.none': { en: 'No brief yet — it appears once the first news sweep finishes.', de: 'Noch kein Bericht – er erscheint nach der ersten Erfassung.' },
  'brief.noAi': { en: 'AI briefs are off (no OpenRouter key on the server).', de: 'KI-Berichte sind aus (kein OpenRouter-Schlüssel).' },
  'brief.more': { en: 'Read full brief', de: 'Ganzen Bericht lesen' },
  'brief.less': { en: 'Show less', de: 'Weniger' },
  'brief.watch': { en: 'Watch next', de: 'Im Blick behalten' },
  'brief.developments': { en: 'Key developments', de: 'Wichtige Entwicklungen' },
  'brief.outlook': { en: 'Outlook', de: 'Ausblick' },
  'brief.indicators': { en: 'Indicators to watch', de: 'Worauf zu achten ist' },
  'brief.short': {
    en: 'Short brief. A full analysis is written when a country is in active conflict or drawing high news interest.',
    de: 'Kurzbericht. Eine ausführliche Analyse gibt es bei aktivem Konflikt oder hohem Nachrichteninteresse.',
  },
  'brief.ai': { en: 'AI-written from live data · {time}', de: 'KI-erstellt aus Live-Daten · {time}' },
  'brief.asof': {
    en: 'Written at {clock}, when world tension was {score} ({label})',
    de: 'Verfasst um {clock}, bei Weltspannung {score} ({label})',
  },
  'brief.failed': { en: 'Couldn’t write a brief right now.', de: 'Bericht konnte gerade nicht erstellt werden.' },
  // country panel
  'cp.country': { en: 'Country', de: 'Land' },
  'cp.threat': { en: 'Threat', de: 'Bedrohung' },
  'cp.threatScore': { en: 'Threat score', de: 'Bedrohungswert' },
  'cp.local': { en: 'Local', de: 'Ortszeit' },
  'cp.close': { en: 'Close panel', de: 'Schließen' },
  'tab.overview': { en: 'Overview', de: 'Überblick' },
  'tab.briefing': { en: 'Briefing', de: 'Lagebericht' },
  'tab.government': { en: 'Government', de: 'Regierung' },
  'tab.news': { en: 'News', de: 'Nachrichten' },
  'tab.situation': { en: 'Situation', de: 'Lage' },
  'tab.economy': { en: 'Economy', de: 'Wirtschaft' },
  'tab.deals': { en: 'Deals & Investment', de: 'Deals & Investment' },
  'cp.capital': { en: 'Capital', de: 'Hauptstadt' },
  'cp.population': { en: 'Population', de: 'Einwohner' },
  'cp.area': { en: 'Land area', de: 'Fläche' },
  'cp.gdp': { en: 'GDP', de: 'BIP' },
  'cp.debt': { en: 'Govt debt', de: 'Staatsschulden' },
  'cp.ofGdp': { en: 'of GDP', de: 'des BIP' },
  'cp.currency': { en: 'Currency', de: 'Währung' },
  'cp.usdRate': { en: 'USD rate', de: 'USD-Kurs' },
  'cp.languages': { en: 'Languages', de: 'Sprachen' },
  'cp.system': { en: 'System', de: 'System' },
  'cp.weather': { en: 'Capital weather', de: 'Wetter in der Hauptstadt' },
  'cp.wind': { en: 'Wind', de: 'Wind' },
  'cp.humidity': { en: 'Humidity', de: 'Luftfeuchte' },
  'cp.precip': { en: 'Precip', de: 'Niederschlag' },
  'cp.clouds': { en: 'Clouds', de: 'Wolken' },
  'cp.neighbours': { en: 'Neighbours', de: 'Nachbarländer' },
  'cp.latest': { en: 'Latest', de: 'Aktuell' },
  'cp.headOfState': { en: 'Head of state', de: 'Staatsoberhaupt' },
  'cp.headOfGov': { en: 'Head of government', de: 'Regierungschef' },
  'cp.legislature': { en: 'Legislature', de: 'Parlament' },
  'cp.seats': { en: 'seats', de: 'Sitze' },
  'cp.noParties': { en: 'Party breakdown not available for this chamber.', de: 'Keine Sitzverteilung für diese Kammer verfügbar.' },
  'cp.nonpartisan': {
    en: 'No political parties: members are appointed or stand as individuals.',
    de: 'Keine politischen Parteien: Mitglieder werden ernannt oder treten als Einzelpersonen an.',
  },
  'cp.noGov': { en: 'No government data available for this country.', de: 'Keine Regierungsdaten für dieses Land.' },
  'cp.last3': { en: 'Last 3 days · {n} stories', de: 'Letzte 3 Tage · {n} Meldungen' },
  'cp.updated': { en: 'updated', de: 'aktualisiert' },
  'cp.noNews': { en: 'No recent coverage found.', de: 'Keine aktuelle Berichterstattung.' },
  'cp.picture': { en: 'Threat picture', de: 'Bedrohungslage' },
  'layers.empty': { en: 'nothing reported right now', de: 'derzeit nichts gemeldet' },
  'rail.show': { en: 'News & signals', de: 'News & Signale' },
  'rail.showMarkets': { en: 'Markets & news', de: 'Märkte & News' },
  'rail.hide': { en: 'Close panel', de: 'Bereich schließen' },
  'sc.title': { en: 'How the score is made', de: 'So setzt sich der Wert zusammen' },
  'sc.sum': { en: '{score} = structural {b} {sign} this week {l}', de: '{score} = strukturell {b} {sign} diese Woche {l}' },
  'sc.baseline': { en: 'Structural risk', de: 'Strukturelles Risiko' },
  'sc.ch.conflict': { en: 'Fighting (7 days)', de: 'Kämpfe (7 Tage)' },
  'sc.ch.recent': { en: 'Fighting (last 24 h)', de: 'Kämpfe (24 Std.)' },
  'sc.ch.deesc': { en: 'Ceasefires & talks', de: 'Waffenruhen & Gespräche' },
  'sc.ch.floor': { en: 'UCDP war floor', de: 'UCDP-Kriegsuntergrenze' },
  'sc.r.ucdp war': { en: 'verified war', de: 'belegter Krieg' },
  'sc.r.ucdp active': { en: 'verified conflict', de: 'belegter Konflikt' },
  'sc.r.capped': { en: 'capped', de: 'begrenzt' },
  'sc.ptsNeg': { en: '−{n} pts', de: '−{n} P.' },
  'sc.ch.hazard': { en: 'Hazards & disasters', de: 'Gefahren & Katastrophen' },
  'sc.ch.unrest': { en: 'Unrest', de: 'Unruhen' },
  'sc.ch.news': { en: 'News surge', de: 'Nachrichtenspitze' },
  'sc.r.escalation': { en: 'rising vs usual', de: 'steigend ggü. üblich' },
  'sc.r.sustained': { en: 'sustained', de: 'anhaltend' },
  'sc.r.official alert': { en: 'official alert', de: 'offizielle Warnung' },
  'sc.r.quiet': { en: 'quiet', de: 'ruhig' },
  'sc.r.unknown': { en: 'unknown', de: 'unbekannt' },
  'sc.pts': { en: '+{n} pts', de: '+{n} P.' },
  'sc.confidence': { en: 'Confidence: {label}', de: 'Verlässlichkeit: {label}' },
  'sc.asof': { en: 'As of {time} · method {v}', de: 'Stand {time} · Methode {v}' },
  'sc.evidence': { en: 'Evidence', de: 'Belege' },
  'sc.provisional': {
    en: 'Provisional keyword score: the full scoring run has not covered this country yet.',
    de: 'Vorläufiger Stichwortwert: Die vollständige Bewertung hat dieses Land noch nicht erfasst.',
  },
  'cp.share': { en: 'Share of the last 3 days’ coverage flagged per category ({f} of {t} stories flagged).', de: 'Anteil der markierten Meldungen der letzten 3 Tage ({f} von {t}).' },
  'cp.driving': { en: 'What’s driving it', de: 'Was sie treibt' },
  'cp.noFlagged': { en: 'No conflict, unrest or crisis coverage in the current window.', de: 'Keine Konflikt-, Unruhe- oder Krisenmeldungen im Zeitraum.' },
  'cp.noThreat': { en: 'No threat reading yet — the sweep hasn’t reached this country.', de: 'Noch kein Wert – die Erfassung hat dieses Land noch nicht erreicht.' },
  'cp.economy': { en: 'Economy', de: 'Wirtschaft' },
  'cp.gdpPc': { en: 'GDP per capita', de: 'BIP pro Kopf' },
  'cp.growth': { en: 'GDP growth', de: 'BIP-Wachstum' },
  'cp.inflation': { en: 'Inflation', de: 'Inflation' },
  'cp.unemployment': { en: 'Unemployment', de: 'Arbeitslosigkeit' },
  'cp.military': { en: 'Military spend', de: 'Militärausgaben' },
  'cp.fx': { en: 'Exchange rate', de: 'Wechselkurs' },
  'cp.loadFail': { en: 'Couldn’t load this country right now. Try again in a moment.', de: 'Land konnte nicht geladen werden. Bitte gleich erneut versuchen.' },
  'cp.dealsText': { en: 'Market signals, regulatory intelligence, opportunities and the WFVI read for {name}.', de: 'Marktsignale, Regulierung, Chancen und WFVI-Einschätzung für {name}.' },
  'cp.dealsOpen': { en: 'Open the deals & investment dossier →', de: 'Deals- & Investment-Dossier öffnen →' },
  'cp.telegram': { en: 'Telegram mentions', de: 'Telegram-Erwähnungen' },
  // terminal
  'term.title': { en: 'News terminal', de: 'Nachrichten-Terminal' },
  'term.world': { en: 'Whole world', de: 'Ganze Welt' },
  'term.following': { en: 'Following the globe', de: 'Folgt dem Globus' },
  'term.follow': { en: 'Follow globe', de: 'Globus folgen' },
  'term.all': { en: 'All', de: 'Alle' },
  'term.flagged': { en: 'Flagged', de: 'Markiert' },
  'term.live': { en: 'Live', de: 'Live' },
  'term.paused': { en: 'Paused', de: 'Pausiert' },
  'term.items': { en: '{n} items', de: '{n} Einträge' },
  'term.empty': { en: 'Nothing matches yet — sources refresh every few minutes.', de: 'Noch nichts – Quellen werden alle paar Minuten aktualisiert.' },
  'term.back': { en: '← Globe', de: '← Globus' },
  'term.filter': { en: 'Filter text…', de: 'Text filtern…' },
  'term.source.telegram': { en: 'Telegram', de: 'Telegram' },
  'term.source.news': { en: 'News', de: 'News' },
  // chat
  'chat.open': { en: 'Ask AI', de: 'KI fragen' },
  'chat.title': { en: 'Ask about the world', de: 'Frag zur Weltlage' },
  'chat.about': { en: 'Focus: {name}', de: 'Fokus: {name}' },
  'chat.placeholder': { en: 'Ask about any country or event…', de: 'Frag zu einem Land oder Ereignis…' },
  'chat.send': { en: 'Send', de: 'Senden' },
  'chat.thinking': { en: 'Thinking…', de: 'Denkt nach…' },
  'chat.hello': {
    en: 'Ask me about what’s happening anywhere — I answer from the live news, Telegram channels and threat data in this app.',
    de: 'Frag mich, was irgendwo passiert – ich antworte aus den Live-News, Telegram-Kanälen und Bedrohungsdaten dieser App.',
  },
  'chat.s1': { en: 'What’s driving world tension today?', de: 'Was treibt die Weltspannung heute?' },
  'chat.s2': { en: 'Summarise the situation in {name}', de: 'Fasse die Lage in {name} zusammen' },
  'chat.s3': { en: 'Which conflicts escalated in the last 24h?', de: 'Welche Konflikte sind in den letzten 24h eskaliert?' },
  'chat.clear': { en: 'Clear', de: 'Leeren' },
  'chat.error': { en: 'Something went wrong — try again.', de: 'Etwas ist schiefgelaufen – bitte erneut.' },
  'chat.disclaimer': { en: 'AI can be wrong. Check sources.', de: 'KI kann irren. Quellen prüfen.' },
  // markets
  'mode.world': { en: 'World', de: 'Welt' },
  'mode.markets': { en: 'Markets', de: 'Märkte' },
  'mk.snapshot': { en: 'Markets now', de: 'Märkte aktuell' },
  'mk.indices': { en: 'Indices', de: 'Indizes' },
  'mk.fx': { en: 'Currencies', de: 'Währungen' },
  'mk.commodities': { en: 'Commodities', de: 'Rohstoffe' },
  'mk.crypto': { en: 'Crypto & risk', de: 'Krypto & Risiko' },
  'mk.lookup': { en: 'Look up a stock', de: 'Aktie suchen' },
  'mk.lookupPh': { en: 'Ticker, e.g. NVDA, SAP.DE, 7203.T', de: 'Ticker, z. B. NVDA, SAP.DE, 7203.T' },
  'mk.go': { en: 'Open', de: 'Öffnen' },
  'mk.movers': { en: 'Index moves today', de: 'Index-Bewegung heute' },
  'mk.news': { en: 'Market news', de: 'Marktnachrichten' },
  'mk.legend': { en: 'Main stock index · today', de: 'Leitindex · heute' },
  'mk.noIndex': { en: 'No index data', de: 'Keine Indexdaten' },
  'mk.stale': { en: 'stale', de: 'veraltet' },
  'mk.asOf': { en: 'as of {d}', de: 'Stand {d}' },
  'tab.markets': { en: 'Markets', de: 'Märkte' },
  'mk.index': { en: 'Benchmark index', de: 'Leitindex' },
  'mk.year': { en: '1 year', de: '1 Jahr' },
  'mk.range52': { en: '52-week range', de: '52-Wochen-Spanne' },
  'mk.companies': { en: 'Largest listed companies', de: 'Größte börsennotierte Unternehmen' },
  'mk.companiesNote': { en: 'Tap a company for its chart, news and an AI note.', de: 'Unternehmen antippen für Chart, News und KI-Notiz.' },
  'mk.noCompanies': { en: 'No company list for this market yet — use “Look up a stock”.', de: 'Noch keine Unternehmensliste – nutze „Aktie suchen“.' },
  'mk.noMarket': { en: 'No stock-market data for this country.', de: 'Keine Börsendaten für dieses Land.' },
  'mk.dayRange': { en: 'Day range', de: 'Tagesspanne' },
  'mk.volume': { en: 'Volume', de: 'Volumen' },
  'mk.exchange': { en: 'Exchange', de: 'Börse' },
  'mk.currency': { en: 'Currency', de: 'Währung' },
  'mk.aiNote': { en: 'What’s moving it', de: 'Was den Kurs bewegt' },
  'mk.drivers': { en: 'Drivers', de: 'Treiber' },
  'mk.risks': { en: 'Watch', de: 'Beobachten' },
  'mk.notAdvice': { en: 'AI summary of recent news — not investment advice.', de: 'KI-Zusammenfassung aktueller News – keine Anlageberatung.' },
  'mk.companyNews': { en: 'Company news', de: 'Unternehmensnews' },
  'mk.noNews': { en: 'No recent news found.', de: 'Keine aktuellen News.' },
  'mk.loading': { en: 'Loading…', de: 'Lädt…' },
  'mk.notFound': { en: 'Couldn’t find that symbol.', de: 'Symbol nicht gefunden.' },
  'mk.ownChart': { en: 'TradingView has no chart for this listing — showing the 1-year price instead.', de: 'TradingView hat keinen Chart – stattdessen der 1-Jahres-Kurs.' },
  // layers
  'layers.title': { en: 'Live layers', de: 'Live-Ebenen' },
  'layers.shipsBaltic': { en: 'Ships: Baltic Sea live (free feed). Worldwide coverage needs an aisstream.io key on the server.', de: 'Schiffe: Ostsee live (freier Feed). Weltweit braucht einen aisstream.io-Schlüssel.' },
  'layers.flightsBlocked': { en: 'All flights: OpenSky blocks anonymous requests from cloud servers. It needs a free OpenSky account set on the server.', de: 'Alle Flüge: OpenSky sperrt anonyme Anfragen von Cloud-Servern – braucht ein kostenloses OpenSky-Konto auf dem Server.' },
  'layer.aircraft': { en: 'Military aircraft', de: 'Militärflugzeuge' },
  'layer.flights': { en: 'All flights', de: 'Alle Flüge' },
  'layer.ships': { en: 'Ships (AIS)', de: 'Schiffe (AIS)' },
  'layer.chokepoints': { en: 'Chokepoints', de: 'Meerengen' },
  'layer.cyber': { en: 'Ransomware victims', de: 'Ransomware-Opfer' },
  'layer.aircraft.src': { en: 'adsb.lol · aircraft broadcasting ADS-B, refreshed every minute', de: 'adsb.lol · ADS-B-Sender, minütlich' },
  'layer.flights.src': { en: 'OpenSky Network · about 15 minutes old', de: 'OpenSky Network · ca. 15 Minuten alt' },
  'layer.ships.src': { en: 'AIS · Digitraffic (Baltic) + aisstream.io (chokepoints, if configured)', de: 'AIS · Digitraffic (Ostsee) + aisstream.io (Meerengen)' },
  'layer.chokepoints.src': { en: 'Risk = highest threat score of the bordering countries', de: 'Risiko = höchster Bedrohungswert der Anrainer' },
  'layer.cyber.src': { en: 'ransomware.live · leak-site posts, last 30 days', de: 'ransomware.live · Leak-Seiten, 30 Tage' },
  'ld.type': { en: 'Type', de: 'Typ' },
  'ld.reg': { en: 'Registration', de: 'Kennung' },
  'ld.alt': { en: 'Altitude', de: 'Höhe' },
  'ld.ground': { en: 'on ground', de: 'am Boden' },
  'ld.speed': { en: 'Speed', de: 'Geschw.' },
  'ld.heading': { en: 'Heading', de: 'Kurs' },
  'ld.origin': { en: 'Registered in', de: 'Registriert in' },
  'ld.asOf': { en: 'Position from', de: 'Position von' },
  'ld.kind': { en: 'Vessel type', de: 'Schiffstyp' },
  'ld.dest': { en: 'Destination', de: 'Ziel' },
  'ld.track': { en: 'Track live on adsb.lol', de: 'Live auf adsb.lol verfolgen' },
  'ld.aircraftNote': { en: 'Only aircraft that switch on their transponder appear; many military flights don’t.', de: 'Nur Flugzeuge mit eingeschaltetem Transponder; viele Militärflüge fehlen.' },
  'ld.risk': { en: 'Risk', de: 'Risiko' },
  'ld.shipsNear': { en: 'Ships tracked nearby', de: 'Schiffe in der Nähe' },
  'ld.riskNote': { en: 'Risk is the highest live threat score among the bordering countries.', de: 'Risiko = höchster Bedrohungswert der Anrainerstaaten.' },
  'ld.victims30': { en: 'Victims, 30 days', de: 'Opfer, 30 Tage' },
  'ld.victims7': { en: 'Victims, 7 days', de: 'Opfer, 7 Tage' },
  'ld.openCyber': { en: 'Open the country’s Cyber tab →', de: 'Cyber-Tab des Landes öffnen →' },
  'ld.cyberNote': { en: 'Organisations named on ransomware gangs’ leak sites — claims, not confirmed breaches.', de: 'Auf Leak-Seiten genannte Organisationen – Behauptungen, keine bestätigten Angriffe.' },
  'ship.cargo': { en: 'Cargo', de: 'Fracht' },
  'ship.tanker': { en: 'Tanker', de: 'Tanker' },
  'ship.passenger': { en: 'Passenger', de: 'Passagier' },
  'ship.military': { en: 'Military', de: 'Militär' },
  'ship.fishing': { en: 'Fishing', de: 'Fischerei' },
  'ship.other': { en: 'Other / unknown', de: 'Sonstige' },
  // cyber
  'tab.cyber': { en: 'Cyber', de: 'Cyber' },
  'cy.title': { en: 'Cyber', de: 'Cyber' },
  'cy.victims': { en: 'Ransomware victims, 30 days', de: 'Ransomware-Opfer, 30 Tage' },
  'cy.victimsNote': { en: 'Organisations named on ransomware gangs’ leak sites. These are the criminals’ claims, not confirmed breaches.', de: 'Auf Leak-Seiten von Ransomware-Gruppen genannte Organisationen – Behauptungen der Täter, nicht bestätigt.' },
  'cy.pending': { en: 'Victim data is still loading (refreshes hourly).', de: 'Opferdaten laden noch (stündlich).' },
  'cy.none': { en: 'No victims posted for this country in the last 30 days.', de: 'Keine Opfer in den letzten 30 Tagen.' },
  'cy.news': { en: 'Cyber news', de: 'Cyber-News' },
  'cy.sources': { en: 'Sources: ransomware.live, Google News', de: 'Quellen: ransomware.live, Google News' },
  'cy.victims30': { en: '{n} victims · 30d', de: '{n} Opfer · 30 T.' },
  'cy.ransomUse': { en: 'used by ransomware', de: 'von Ransomware genutzt' },
  'cy.groups': { en: 'Most active gangs', de: 'Aktivste Gruppen' },
  'cy.kevNote': { en: 'Newest flaws CISA confirms are exploited in the wild.', de: 'Neueste Lücken, die laut CISA aktiv ausgenutzt werden.' },
  'time.justNow': { en: 'just now', de: 'gerade eben' },
  'time.m': { en: '{n}m ago', de: 'vor {n} Min.' },
  'time.h': { en: '{n}h ago', de: 'vor {n} Std.' },
  'time.d': { en: '{n}d ago', de: 'vor {n} T.' },
} as const;

export type StringKey = keyof typeof STRINGS;

interface LangValue {
  lang: Lang;
  setLang: (l: Lang) => void;
  t: (key: StringKey, vars?: Record<string, string | number>) => string;
  ago: (ms: number) => string;
  /** Country display name in the current language. */
  cname: (entry: { name: string; nameDe?: string } | undefined, fallback?: string) => string;
}

const LangContext = createContext<LangValue | null>(null);

function readLang(): Lang {
  try {
    const v = localStorage.getItem(LS_LANG);
    if (v === 'de' || v === 'en') return v;
    return navigator.language?.toLowerCase().startsWith('de') ? 'de' : 'en';
  } catch {
    return 'en';
  }
}

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(readLang);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    try {
      localStorage.setItem(LS_LANG, l);
    } catch {
      /* ignore */
    }
  }, []);

  const value = useMemo<LangValue>(() => {
    const t = (key: StringKey, vars?: Record<string, string | number>) => {
      let s: string = STRINGS[key]?.[lang] ?? STRINGS[key]?.en ?? key;
      if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
      return s;
    };
    const ago = (ms: number) => {
      const m = Math.max(0, Math.round((Date.now() - ms) / 60000));
      if (m < 1) return t('time.justNow');
      if (m < 60) return t('time.m', { n: m });
      const h = Math.round(m / 60);
      if (h < 24) return t('time.h', { n: h });
      return t('time.d', { n: Math.round(h / 24) });
    };
    const cname = (entry: { name: string; nameDe?: string } | undefined, fallback = '') =>
      entry ? (lang === 'de' && entry.nameDe ? entry.nameDe : entry.name) : fallback;
    return { lang, setLang, t, ago, cname };
  }, [lang, setLang]);

  return <LangContext.Provider value={value}>{children}</LangContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useLang(): LangValue {
  const ctx = useContext(LangContext);
  if (!ctx) throw new Error('useLang must be used within LangProvider');
  return ctx;
}
