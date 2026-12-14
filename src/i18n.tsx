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
  'legend.title': { en: 'Threat level · from live news', de: 'Bedrohungslage · Live-News' },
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
  'globe.unavailable': { en: 'Couldn’t load the world map.', de: 'Weltkarte konnte nicht geladen werden.' },
  'globe.retry': { en: 'Retry', de: 'Erneut versuchen' },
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
  'brief.loadFailed': { en: 'Couldn’t load the brief. Retrying…', de: 'Bericht konnte nicht geladen werden. Neuer Versuch…' },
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
  'sc.r.escalation': { en: 'above usual', de: 'über üblich' },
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
  // score breakdown (redesigned)
  'sc.s.base': { en: 'Structural', de: 'Strukturell' },
  'sc.s.conflict': { en: 'Fighting 7 d', de: 'Kämpfe 7 T.' },
  'sc.s.recent': { en: 'Last 24 h', de: 'Letzte 24 Std.' },
  'sc.s.hazard': { en: 'Hazards', de: 'Gefahren' },
  'sc.s.unrest': { en: 'Unrest', de: 'Unruhen' },
  'sc.s.news': { en: 'News surge', de: 'Nachrichtenspitze' },
  'sc.s.deesc': { en: 'Ceasefires', de: 'Waffenruhen' },
  'sc.s.floor': { en: 'War floor', de: 'Kriegsuntergrenze' },
  'sc.r.recent': { en: 'active', de: 'aktiv' },
  'sc.r.above': { en: 'above usual', de: 'über üblich' },
  'sc.r.ceasefire': { en: 'offsetting', de: 'mindernd' },
  'sc.parts': { en: 'What adds up to the score', de: 'Woraus sich der Wert zusammensetzt' },
  'sc.thisWeek': { en: 'This week', de: 'Diese Woche' },
  'sc.stability': { en: 'Stability risk', de: 'Stabilitätsrisiko' },
  'sc.stabilityNote': { en: 'World Bank {year}', de: 'Weltbank {year}' },
  'sc.stabilityEst': { en: 'no World Bank figure · median used', de: 'kein Weltbank-Wert · Median verwendet' },
  'sc.deaths': { en: 'Verified deaths / month', de: 'Belegte Tote / Monat' },
  'sc.deathsNote': { en: 'UCDP {from} – {to}', de: 'UCDP {from} – {to}' },
  'sc.deathsYearly': { en: 'UCDP yearly average', de: 'UCDP-Jahresmittel' },
  'sc.unknownShort': { en: 'unknown', de: 'unbekannt' },
  'sc.quietLine': { en: 'Nothing from {list}', de: 'Nichts aus {list}' },
  'sc.unknownLine': { en: 'Too little data: {list}', de: 'Zu wenig Daten: {list}' },
  'sc.and': { en: 'and', de: 'und' },
  'sc.showN': { en: 'Show {n} reports', de: '{n} Meldungen zeigen' },
  'sc.show1': { en: 'Show 1 report', de: '1 Meldung zeigen' },
  'sc.hideN': { en: 'Hide reports', de: 'Meldungen ausblenden' },
  'sc.floorTitle': { en: 'Verified war · floor {floor}', de: 'Belegter Krieg · Untergrenze {floor}' },
  'sc.floorTitleActive': { en: 'Verified conflict · floor {floor}', de: 'Belegter Konflikt · Untergrenze {floor}' },
  'sc.floorLifted': { en: 'lifted the score by {pts}', de: 'hebt den Wert um {pts} an' },
  'sc.floorReached': { en: 'already reached without it', de: 'auch ohne sie erreicht' },
  'sc.confShort': { en: '{label} confidence', de: 'Verlässlichkeit {label}' },
  'sc.conf.High': { en: 'High', de: 'hoch' },
  'sc.conf.Medium': { en: 'Medium', de: 'mittel' },
  'sc.conf.Low': { en: 'Low', de: 'niedrig' },
  'sc.confWhy': { en: 'Why?', de: 'Warum?' },
  'sc.sev': { en: 'Severity {n} of 3', de: 'Schwere {n} von 3' },
  'sc.stackLabel': { en: 'Score {score} made of: {parts}', de: 'Wert {score} besteht aus: {parts}' },
  'sc.net': { en: 'Score', de: 'Wert' },
  // contract messages (server `lines` / `noteMsgs`)
  'sc.m.unknown': { en: 'Too little coverage to tell ({n} stories in 7 days)', de: 'Zu wenig Berichterstattung für eine Aussage ({n} Meldungen in 7 Tagen)' },
  'sc.m.fight': { en: '{n} fighting stories in 7 days, {attacks} direct attacks', de: '{n} Meldungen über Kämpfe in 7 Tagen, {attacks} direkte Angriffe' },
  'sc.m.fightAttacker': { en: '{n} as the attacker', de: '{n} als Angreifer' },
  'sc.m.fightCorrob': { en: 'counted ×{x} until UCDP verifies violence here', de: '×{x} gewichtet, bis UCDP hier Gewalt belegt' },
  'sc.m.fightCapped': { en: 'scaled to keep the total at 100', de: 'skaliert, damit die Summe bei 100 bleibt' },
  'sc.m.fightGated': { en: 'scaled to stop at {cap}: Severe needs UCDP war-level violence', de: 'bei {cap} begrenzt: „Schwer“ setzt von UCDP belegte Kriegsgewalt voraus' },
  'sc.m.quiet': { en: 'No fighting reported in 7 days', de: 'Keine Kämpfe in 7 Tagen gemeldet' },
  'sc.m.recent': { en: 'Weighted fighting reports in the last 24 h: {v}', de: 'Gewichtete Kampfmeldungen in den letzten 24 Std.: {v}' },
  'sc.m.recent.quiet': { en: 'No fighting reported in the last 24 h', de: 'Keine Kämpfe in den letzten 24 Std. gemeldet' },
  'sc.m.hazard': { en: '{n} incidents in 7 days, {pct}% of coverage', de: '{n} Ereignisse in 7 Tagen, {pct} % der Berichterstattung' },
  'sc.m.unrest': { en: '{n} stories in 7 days, {pct}% of coverage', de: '{n} Meldungen in 7 Tagen, {pct} % der Berichterstattung' },
  'sc.m.vsUsual': { en: 'last 24 h {today} vs usual {usual}', de: 'letzte 24 Std. {today} ggü. üblich {usual}' },
  'sc.m.gdacs': { en: 'GDACS {level} alert: {type} {name}', de: 'GDACS-Warnung {level}: {type} {name}' },
  'sc.m.quietHazard': { en: 'No hazards reported in 7 days', de: 'Keine Gefahren in 7 Tagen gemeldet' },
  'sc.m.quietUnrest': { en: 'No unrest reported in 7 days', de: 'Keine Unruhen in 7 Tagen gemeldet' },
  'sc.m.newsNeeds': { en: 'Needs {need} days of history (has {have})', de: 'Braucht {need} Tage Verlauf (hat {have})' },
  'sc.m.news': { en: '{today} weighted stories in 24 h vs usual {usual}', de: '{today} gewichtete Meldungen in 24 Std. ggü. üblich {usual}' },
  'sc.m.deesc': { en: '{n} stories of ceasefires or talks in 7 days', de: '{n} Meldungen über Waffenruhen oder Gespräche in 7 Tagen' },
  'sc.m.deescNoFight': { en: '{n} stories of ceasefires or talks, but no fighting to offset', de: '{n} Meldungen über Waffenruhen oder Gespräche, aber keine Kämpfe zum Ausgleichen' },
  'sc.m.deescNone': { en: 'No ceasefire or truce reporting in 7 days', de: 'Keine Meldungen über Waffenruhen in 7 Tagen' },
  'sc.m.floorWar': {
    en: 'UCDP war: ≈ {deaths} state-based deaths/yr ({from} – {to}) and {attacks} direct-attack reports this week → at least {floor}',
    de: 'UCDP-Krieg: ≈ {deaths} Tote/Jahr in staatlichen Konflikten ({from} – {to}) und {attacks} Meldungen direkter Angriffe diese Woche → mindestens {floor}',
  },
  'sc.m.floorActive': {
    en: 'UCDP active conflict: ≈ {deaths} deaths/yr in the country and a direct attack this week → at least {floor}',
    de: 'UCDP aktiver Konflikt: ≈ {deaths} Tote/Jahr im Land und ein direkter Angriff diese Woche → mindestens {floor}',
  },
  'sc.m.floorLift': { en: 'lifts the score by {pts}', de: 'hebt den Wert um {pts} an' },
  'sc.m.floorReached': { en: 'already reached without it', de: 'auch ohne sie erreicht' },
  'sc.m.floorNoAttack': {
    en: 'UCDP shows war-level violence, but no direct-attack report this week: no floor',
    de: 'UCDP zeigt Gewalt auf Kriegsniveau, aber keine Meldung direkter Angriffe diese Woche: keine Untergrenze',
  },
  'sc.m.floorNone': { en: 'No UCDP war floor', de: 'Keine UCDP-Kriegsuntergrenze' },
  'sc.m.stability': { en: 'Stability {score}/100 (World Bank {year}, {pv})', de: 'Stabilität {score}/100 (Weltbank {year}, {pv})' },
  'sc.m.stabilityUnknown': { en: 'Stability unknown (no World Bank figure; median used)', de: 'Stabilität unbekannt (kein Weltbank-Wert; Median verwendet)' },
  'sc.m.ucdpRecent': {
    en: '≈ {perMonth} verified deaths/month (UCDP {from} – {to}: {located} in the country, {abroad} where its government fought abroad)',
    de: '≈ {perMonth} belegte Tote/Monat (UCDP {from} – {to}: {located} im Land, {abroad} bei Einsätzen der Regierung im Ausland)',
  },
  'sc.m.ucdpYearly': { en: '≈ {perMonth} verified deaths/month (UCDP yearly ≈ {perYear})', de: '≈ {perMonth} belegte Tote/Monat (UCDP jährlich ≈ {perYear})' },
  'sc.m.ucdpUnknown': { en: 'Armed violence unknown (UCDP unavailable)', de: 'Bewaffnete Gewalt unbekannt (UCDP nicht verfügbar)' },
  'sc.m.history': { en: '{have} of 14 days of news history', de: '{have} von 14 Tagen Nachrichtenverlauf' },
  'sc.m.oneType': { en: 'one source type ({type})', de: 'nur eine Quellenart ({type})' },
  'sc.m.noSources': { en: 'no sources yet', de: 'noch keine Quellen' },
  'sc.m.notFetched': { en: 'news not fetched yet', de: 'Nachrichten noch nicht abgerufen' },
  'sc.m.stale': { en: 'news more than 3 h old', de: 'Nachrichten älter als 3 Std.' },
  'sc.m.partsUnknown': { en: '{n} part(s) unknown', de: '{n} Teil(e) unbekannt' },
  'sc.m.noWgi': { en: 'no World Bank stability figure (median used)', de: 'kein Weltbank-Stabilitätswert (Median verwendet)' },
  'sc.m.noUcdpWindow': { en: 'no recent UCDP window (annual history used)', de: 'kein aktuelles UCDP-Fenster (Jahresdaten verwendet)' },
  // misc chrome
  'top.sources': { en: 'Sources', de: 'Quellen' },
  'top.searchShort': { en: 'Search', de: 'Suchen' },
  'top.searchPh': { en: 'Country (Enter) or filter news…', de: 'Land (Enter) oder News filtern…' },
  'top.liveAlerts': { en: 'Live alerts', de: 'Live-Warnungen' },
  'top.liveAlertsOpen': { en: 'Open the Intelligence dashboard', de: 'Lagebild-Dashboard öffnen' },
  'lens.title': { en: 'Signal Lens', de: 'Signal-Linse' },
  'lens.note': { en: 'Filters the Business & Markets news list', de: 'Filtert die Liste „Wirtschaft & Märkte“' },
  'lens.match': { en: '{m} of {n} stories match', de: '{m} von {n} Meldungen passen' },
  'lens.clear': { en: 'Clear', de: 'Zurücksetzen' },
  'lens.gain': { en: 'Gain', de: 'Erkenntnis' },
  'lens.deal': { en: 'Deal', de: 'Deal' },
  'lens.invest': { en: 'Invest', de: 'Investition' },
  'lens.trade': { en: 'Trade', de: 'Handel' },
  'lens.partner': { en: 'Partner', de: 'Partner' },
  'lens.risk': { en: 'Risk', de: 'Risiko' },
  'lens.diplo': { en: 'Diplomatic', de: 'Diplomatie' },
  'lens.strategic': { en: 'Strategic', de: 'Strategisch' },
  'lens.high': { en: 'High Priority', de: 'Hohe Priorität' },
  'cp.acting': { en: 'Acting {office}', de: 'Kommissarisch: {office}' },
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
  'ld.lost': { en: 'Lost contact: no longer in the latest feed (landed, out of range or transponder off).', de: 'Kontakt verloren: nicht mehr in den aktuellen Daten (gelandet, außer Reichweite oder Transponder aus).' },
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

/** A translatable server message (see the API contract: score `lines` / `noteMsgs`). */
export interface Msg {
  k: string;
  v?: Record<string, string | number>;
}

interface LangValue {
  lang: Lang;
  setLang: (l: Lang) => void;
  t: (key: StringKey, vars?: Record<string, string | number>) => string;
  ago: (ms: number | null | undefined) => string;
  /** A server score message (`sc.m.<k>`, channel-specific `sc.m.<ch>.<k>` first), numbers and dates in the locale; null when untranslated. */
  tm: (msg: Msg, ch?: string) => string | null;
  /** A number in the current locale (up to `digits` decimals). */
  num: (n: number, digits?: number) => string;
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
    const locale = lang === 'de' ? 'de-DE' : 'en-GB';
    const ago = (ms: number | null | undefined) => {
      // Missing or bogus stamps (undefined → NaN, 0 → 1970) get a dash, not "NaNd" / "20,000d ago".
      if (ms == null || !Number.isFinite(ms) || ms <= 0) return '—';
      const date = () =>
        new Date(ms).toLocaleDateString(locale, {
          day: 'numeric',
          month: 'short',
          ...(new Date(ms).getFullYear() !== new Date().getFullYear() && { year: 'numeric' }),
        });
      const diff = Date.now() - ms;
      // A few minutes ahead is clock skew ("just now"); further ahead is a real
      // future time, so show its date rather than pretend it just happened.
      if (diff < -5 * 60000) return date();
      // Floor, not round: 90 minutes is "1h ago", not "2h ago".
      const m = Math.floor(Math.max(0, diff) / 60000);
      if (m < 1) return t('time.justNow');
      if (m < 60) return t('time.m', { n: m });
      const h = Math.floor(m / 60);
      if (h < 24) return t('time.h', { n: h });
      const d = Math.floor(h / 24);
      // Past a month a relative age stops being useful; show the date.
      return d <= 30 ? t('time.d', { n: d }) : date();
    };
    const num = (n: number, digits = 1) => n.toLocaleString(locale, { maximumFractionDigits: digits });
    const fmtVal = (v: string | number): string => {
      if (typeof v === 'number') return num(v, Number.isInteger(v) ? 0 : Math.abs(v) < 10 ? 2 : 1);
      if (/^\d{4}-\d{2}-\d{2}$/.test(v))
        return new Date(`${v}T12:00:00Z`).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
      return v;
    };
    const tm = (msg: Msg, ch?: string): string | null => {
      const table = STRINGS as Record<string, { en: string; de: string }>;
      const entry = (ch && table[`sc.m.${ch}.${msg.k}`]) || table[`sc.m.${msg.k}`];
      if (!entry) return null;
      let s: string = entry[lang] ?? entry.en;
      for (const [k, v] of Object.entries(msg.v ?? {})) s = s.split(`{${k}}`).join(fmtVal(v));
      return s;
    };
    const cname = (entry: { name: string; nameDe?: string } | undefined, fallback = '') =>
      entry ? (lang === 'de' && entry.nameDe ? entry.nameDe : entry.name) : fallback;
    return { lang, setLang, t, ago, cname, tm, num };
  }, [lang, setLang]);

  return <LangContext.Provider value={value}>{children}</LangContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useLang(): LangValue {
  const ctx = useContext(LangContext);
  if (!ctx) throw new Error('useLang must be used within LangProvider');
  return ctx;
}
