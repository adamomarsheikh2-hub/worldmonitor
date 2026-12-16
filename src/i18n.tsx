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
  'tension.Guarded': { en: 'Guarded', de: 'Leicht erhöht' },
  'tension.Elevated': { en: 'Elevated', de: 'Erhöht' },
  'tension.High': { en: 'High', de: 'Hoch' },
  'tension.Critical': { en: 'Critical', de: 'Kritisch' },
  'tension.conflict': { en: 'Conflict load', de: 'Konfliktlast' },
  'tension.powers': { en: 'Great-power friction', de: 'Großmächte-Reibung' },
  'tension.breadth': { en: 'Breadth of instability', de: 'Breite der Instabilität' },
  // threat levels
  'lvl.Stable': { en: 'Stable', de: 'Stabil' },
  'lvl.Guarded': { en: 'Guarded', de: 'Leicht erhöht' },
  'lvl.Elevated': { en: 'Elevated', de: 'Erhöht' },
  'lvl.High': { en: 'High', de: 'Hoch' },
  'lvl.Severe': { en: 'Severe', de: 'Kritisch' },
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
  'globe.hint': { en: 'Drag to rotate · Scroll / pinch to zoom · Tap or click a country', de: 'Ziehen zum Drehen · Scrollen / Pinch zum Zoomen · Land antippen oder anklicken' },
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
  'brief.loadFailed': { en: 'Couldn’t load the brief.', de: 'Bericht konnte nicht geladen werden.' },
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
  'tab.deals': { en: 'Deals & Investment', de: 'Geschäfte & Investitionen' },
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
  'cp.last3': { en: 'Last 3 days · {n} {n:story|stories}', de: 'Letzte 3 Tage · {n} {n:Meldung|Meldungen}' },
  'cp.updated': { en: 'updated', de: 'aktualisiert' },
  'cp.noNews': { en: 'No recent coverage found.', de: 'Keine aktuelle Berichterstattung.' },
  'cp.picture': { en: 'Threat picture', de: 'Bedrohungslage' },
  'layers.empty': { en: 'nothing reported right now', de: 'derzeit nichts gemeldet' },
  'rail.show': { en: 'News & signals', de: 'News & Signale' },
  'rail.showMarkets': { en: 'Markets & news', de: 'Märkte & News' },
  'rail.hide': { en: 'Close panel', de: 'Bereich schließen' },
  'rail.minimize': { en: 'Minimize panel', de: 'Bereich minimieren' },
  'rail.expand': { en: 'Expand panel', de: 'Bereich aufklappen' },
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
  'sc.showN': { en: 'Show {n} {n:report|reports}', de: '{n} {n:Meldung|Meldungen} zeigen' },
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
  'sc.m.unknown': { en: 'Too little coverage to tell ({n} {n:story|stories} in 7 days)', de: 'Zu wenig Berichterstattung für eine Aussage ({n} {n:Meldung|Meldungen} in 7 Tagen)' },
  'sc.m.fight': {
    en: '{n} fighting {n:story|stories} in 7 days, {attacks} direct {attacks:attack|attacks}',
    de: '{n} {n:Meldung|Meldungen} über Kämpfe in 7 Tagen, {attacks} {attacks:direkter Angriff|direkte Angriffe}',
  },
  'sc.m.fightAttacker': { en: '{n} as the attacker', de: '{n} als Angreifer' },
  'sc.m.fightCorrob': { en: 'counted ×{x} until UCDP verifies violence here', de: '×{x} gewichtet, bis UCDP hier Gewalt belegt' },
  'sc.m.fightCapped': { en: 'scaled to keep the total at 100', de: 'skaliert, damit die Summe bei 100 bleibt' },
  'sc.m.fightGated': { en: 'scaled to stop at {cap}: Severe needs UCDP war-level violence', de: 'bei {cap} begrenzt: „Kritisch“ setzt von UCDP belegte Kriegsgewalt voraus' },
  'sc.m.quiet': { en: 'No fighting reported in 7 days', de: 'Keine Kämpfe in 7 Tagen gemeldet' },
  'sc.m.recent': { en: 'Weighted fighting reports in the last 24 h: {v}', de: 'Gewichtete Kampfmeldungen in den letzten 24 Std.: {v}' },
  'sc.m.recent.quiet': { en: 'No fighting reported in the last 24 h', de: 'Keine Kämpfe in den letzten 24 Std. gemeldet' },
  'sc.m.hazard': { en: '{n} {n:incident|incidents} in 7 days, {pct}% of coverage', de: '{n} {n:Ereignis|Ereignisse} in 7 Tagen, {pct} % der Berichterstattung' },
  'sc.m.unrest': { en: '{n} {n:story|stories} in 7 days, {pct}% of coverage', de: '{n} {n:Meldung|Meldungen} in 7 Tagen, {pct} % der Berichterstattung' },
  'sc.m.vsUsual': { en: 'last 24 h {today} vs usual {usual}', de: 'letzte 24 Std. {today} ggü. üblich {usual}' },
  'sc.m.gdacs': { en: 'GDACS {level} alert: {type} {name}', de: 'GDACS-Warnung {level}: {type} {name}' },
  'sc.m.quietHazard': { en: 'No hazards reported in 7 days', de: 'Keine Gefahren in 7 Tagen gemeldet' },
  'sc.m.quietUnrest': { en: 'No unrest reported in 7 days', de: 'Keine Unruhen in 7 Tagen gemeldet' },
  'sc.m.newsNeeds': { en: 'Needs {need} days of history (has {have})', de: 'Braucht {need} Tage Verlauf (hat {have})' },
  'sc.m.news': {
    en: '{today} weighted {today:story|stories} in 24 h vs usual {usual}',
    de: '{today} {today:gewichtete Meldung|gewichtete Meldungen} in 24 Std. ggü. üblich {usual}',
  },
  'sc.m.deesc': { en: '{n} {n:story|stories} of ceasefires or talks in 7 days', de: '{n} {n:Meldung|Meldungen} über Waffenruhen oder Gespräche in 7 Tagen' },
  'sc.m.deescNoFight': { en: '{n} {n:story|stories} of ceasefires or talks, but no fighting to offset', de: '{n} {n:Meldung|Meldungen} über Waffenruhen oder Gespräche, aber keine Kämpfe zum Ausgleichen' },
  'sc.m.deescNone': { en: 'No ceasefire or truce reporting in 7 days', de: 'Keine Meldungen über Waffenruhen in 7 Tagen' },
  'sc.m.floorWar': {
    en: 'UCDP war: ≈ {deaths} state-based deaths/yr ({from} – {to}) and {attacks} direct-attack {attacks:report|reports} this week → at least {floor}',
    de: 'UCDP-Krieg: ≈ {deaths} Tote/Jahr in staatlichen Konflikten ({from} – {to}) und {attacks} {attacks:Meldung|Meldungen} direkter Angriffe diese Woche → mindestens {floor}',
  },
  'sc.m.floorActive': {
    en: 'UCDP active conflict: ≈ {deaths} deaths/yr in the country and a direct attack this week → at least {floor}',
    de: 'UCDP aktiver Konflikt: ≈ {deaths} Tote/Jahr im Land und ein direkter Angriff diese Woche → mindestens {floor}',
  },
  'sc.m.floorWarQuiet': {
    en: 'UCDP war: ≈ {deaths} state-based deaths/yr in the country ({from} – {to}), no direct-attack report this week → at least {floor}',
    de: 'UCDP-Krieg: ≈ {deaths} Tote/Jahr in staatlichen Konflikten im Land ({from} – {to}), keine Meldung direkter Angriffe diese Woche → mindestens {floor}',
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
  'sc.m.acledRecent': {
    en: '≈ {perMonth} recorded deaths/month (ACLED {from} – {to}: {total}; UCDP ≈ {ucdp}/month, which misses much gang violence)',
    de: '≈ {perMonth} erfasste Tote/Monat (ACLED {from} – {to}: {total}; UCDP ≈ {ucdp}/Monat, erfasst Bandengewalt kaum)',
  },
  'sc.m.ucdpYearly': { en: '≈ {perMonth} verified deaths/month (UCDP yearly ≈ {perYear})', de: '≈ {perMonth} belegte Tote/Monat (UCDP jährlich ≈ {perYear})' },
  'sc.m.ucdpUnknown': { en: 'Armed violence unknown (UCDP unavailable)', de: 'Bewaffnete Gewalt unbekannt (UCDP nicht verfügbar)' },
  'sc.m.history': { en: '{have} of 14 days of news history', de: '{have} von 14 Tagen Nachrichtenverlauf' },
  'sc.m.oneType': { en: 'one source type ({type})', de: 'nur eine Quellenart ({type})' },
  'sc.m.noSources': { en: 'no sources yet', de: 'noch keine Quellen' },
  'sc.m.notFetched': { en: 'news not fetched yet', de: 'Nachrichten noch nicht abgerufen' },
  'sc.m.stale': { en: 'news more than 3 h old', de: 'Nachrichten älter als 3 Std.' },
  'sc.m.partsUnknown': { en: '{n} {n:part|parts} unknown', de: '{n} {n:Teil|Teile} unbekannt' },
  'sc.m.noWgi': { en: 'no World Bank stability figure (median used)', de: 'kein Weltbank-Stabilitätswert (Median verwendet)' },
  'sc.m.noUcdpWindow': { en: 'no recent UCDP window (annual history used)', de: 'kein aktuelles UCDP-Fenster (Jahresdaten verwendet)' },
  // misc chrome
  'top.sources': { en: 'Sources', de: 'Quellen' },
  'top.searchShort': { en: 'Search', de: 'Suchen' },
  'top.searchPh': { en: 'Country (Enter) or filter news…', de: 'Land (Enter) oder News filtern…' },
  // "Breaking" strip under the top bar (AlertTicker)
  'brk.label': { en: 'Breaking', de: 'Eilmeldungen' },
  'brk.labelTop': { en: 'Top stories', de: 'Top-Meldungen' },
  'brk.open': { en: 'Open the live news terminal', de: 'Live-Nachrichtenterminal öffnen' },
  'brk.country': { en: 'Open {name}', de: '{name} öffnen' },
  'brk.more': { en: '+{n} {n:outlet|outlets}', de: '+{n} {n:Medium|Medien}' },
  'brk.lvl.critical': { en: 'Critical', de: 'Kritisch' },
  'brk.lvl.high': { en: 'High', de: 'Hoch' },
  'brk.lvl.medium': { en: 'Notable', de: 'Bedeutend' },
  'brk.lvl.info': { en: 'Political / diplomatic', de: 'Politik / Diplomatie' },
  'brk.lvl.deesc': { en: 'De-escalation', de: 'Deeskalation' },
  'lens.title': { en: 'Signal Lens', de: 'Signal-Linse' },
  'lens.note': { en: 'Filters the Business & Markets news list', de: 'Filtert die Liste „Wirtschaft & Märkte“' },
  'lens.match': { en: '{m} of {n} {n:story|stories} {m:matches|match}', de: '{m} von {n} {n:Meldung|Meldungen} {m:passt|passen}' },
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
  // Wikidata office labels arrive in English only, so the German marker trails the label.
  'cp.acting': { en: 'Acting {office}', de: '{office} (kommissarisch)' },
  'cp.share': { en: 'Share of the last 3 days’ coverage flagged per category ({f} of {t} {t:story|stories} flagged).', de: 'Anteil der markierten Meldungen der letzten 3 Tage ({f} von {t}).' },
  'cp.driving': { en: 'What’s driving it', de: 'Was dahintersteckt' },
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
  'cp.dealsOpen': { en: 'Open the deals & investment dossier →', de: 'Dossier zu Geschäften & Investitionen öffnen →' },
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
  'term.items': { en: '{n} {n:item|items}', de: '{n} {n:Eintrag|Einträge}' },
  'term.empty': { en: 'Nothing matches these filters. Sources refresh every few minutes.', de: 'Kein Eintrag passt zu diesen Filtern. Quellen werden alle paar Minuten aktualisiert.' },
  'term.none': { en: 'No entries yet. Sources refresh every few minutes.', de: 'Noch keine Einträge. Quellen werden alle paar Minuten aktualisiert.' },
  'term.loading': { en: 'Loading entries…', de: 'Einträge werden geladen…' },
  'term.error': { en: 'Couldn’t load the entries.', de: 'Einträge konnten nicht geladen werden.' },
  'term.stale': { en: 'Couldn’t refresh; showing the last entries loaded.', de: 'Aktualisierung fehlgeschlagen; zuletzt geladene Einträge werden gezeigt.' },
  'term.clear': { en: 'Clear filters', de: 'Filter zurücksetzen' },
  'term.pick': { en: 'Country…', de: 'Land…' },
  'term.noCountry': { en: 'No country found', de: 'Kein Land gefunden' },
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
  'chat.err.ai-off': { en: 'The AI chat is switched off on this server.', de: 'Der KI-Chat ist auf diesem Server ausgeschaltet.' },
  'chat.err.rate-minute': { en: 'Too many questions at once. Wait a minute, then try again.', de: 'Zu viele Fragen auf einmal. Bitte eine Minute warten und erneut versuchen.' },
  'chat.err.rate-day': { en: 'Daily question limit reached. Try again tomorrow.', de: 'Tageslimit für Fragen erreicht. Bitte morgen erneut versuchen.' },
  'chat.err.ai-failed': { en: 'The AI didn’t answer. Try again.', de: 'Die KI hat nicht geantwortet. Bitte erneut versuchen.' },
  'chat.err.bad-request': { en: 'That question couldn’t be sent. Try rewording it.', de: 'Die Frage konnte nicht gesendet werden. Bitte anders formulieren.' },
  'chat.err.timeout': { en: 'The answer took too long. Try again.', de: 'Die Antwort hat zu lange gedauert. Bitte erneut versuchen.' },
  'chat.err.network': { en: 'No connection to the server. Try again.', de: 'Keine Verbindung zum Server. Bitte erneut versuchen.' },
  'chat.disclaimer': { en: 'AI can be wrong. Check sources.', de: 'KI kann irren. Quellen prüfen.' },
  // markets
  'mode.world': { en: 'World', de: 'Welt' },
  'mode.markets': { en: 'Markets', de: 'Märkte' },
  'mk.snapshot': { en: 'Markets now', de: 'Märkte aktuell' },
  'mk.indices': { en: 'Indices', de: 'Indizes' },
  'mk.fx': { en: 'Currencies', de: 'Währungen' },
  'mk.commodities': { en: 'Commodities', de: 'Rohstoffe' },
  'mk.crypto': { en: 'Crypto & risk', de: 'Krypto & Risiko' },
  'mk.lookup': { en: 'Search markets', de: 'Märkte durchsuchen' },
  'mk.searchPh': { en: 'Company or ticker, e.g. RHM', de: 'Firma oder Kürzel, z. B. RHM' },
  'mk.searchPhShort': { en: 'Company or ticker', de: 'Firma oder Kürzel' },
  'mk.clearSearch': { en: 'Clear search', de: 'Suche leeren' },
  'mk.results': { en: 'Search results', de: 'Suchergebnisse' },
  'mk.searching': { en: 'Searching…', de: 'Suche läuft…' },
  'mk.noHits': { en: 'Nothing found for “{q}”. Try the company name, the ticker or EXCHANGE:TICKER, e.g. XETR:RHM.', de: 'Nichts gefunden für „{q}“. Versuche Firmenname, Kürzel oder BÖRSE:KÜRZEL, z. B. XETR:RHM.' },
  'mk.partial': { en: 'The full search isn’t answering; showing only the built-in list.', de: 'Die volle Suche antwortet nicht; nur die eingebaute Liste wird gezeigt.' },
  'mk.searchFail': { en: 'The search didn’t answer.', de: 'Die Suche hat nicht geantwortet.' },
  'mk.linkOnly': { en: 'TradingView link only', de: 'nur TradingView-Link' },
  'mk.kind.stock': { en: 'Stock', de: 'Aktie' },
  'mk.kind.etf': { en: 'ETF', de: 'ETF' },
  'mk.kind.index': { en: 'Index', de: 'Index' },
  'mk.kind.currency': { en: 'Currency pair', de: 'Währungspaar' },
  'mk.kind.commodity': { en: 'Commodity', de: 'Rohstoff' },
  'mk.kind.crypto': { en: 'Cryptocurrency', de: 'Kryptowährung' },
  'mk.kind.other': { en: 'Symbol', de: 'Symbol' },
  'mk.chartOf': { en: 'TradingView chart {s}', de: 'TradingView-Chart {s}' },
  'mk.noChart': { en: 'No chart or price here: our price source doesn’t carry this listing and TradingView’s free chart doesn’t show this exchange.', de: 'Hier gibt es weder Chart noch Kurs: Unsere Kursquelle führt diesen Titel nicht, und der kostenlose TradingView-Chart zeigt diese Börse nicht.' },
  'mk.tvFailed': { en: 'TradingView’s chart didn’t load; showing the 1-year price instead.', de: 'Der TradingView-Chart wurde nicht geladen; stattdessen der 1-Jahres-Kurs.' },
  'mk.spotNote': { en: 'The chart shows the spot price; the figure above is the nearest futures contract.', de: 'Der Chart zeigt den Spotpreis; der Wert oben ist der nächste Terminkontrakt.' },
  'mk.onTradingView': { en: 'View on TradingView', de: 'Auf TradingView ansehen' },
  'mk.newsFail': { en: 'The news search didn’t answer.', de: 'Die Nachrichtensuche hat nicht geantwortet.' },
  'mk.movers': { en: 'Index moves today', de: 'Index-Bewegung heute' },
  'mk.news': { en: 'Market news', de: 'Marktnachrichten' },
  'mk.stale': { en: 'stale', de: 'veraltet' },
  'mk.asOf': { en: 'as of {d}', de: 'Stand {d}' },
  'tab.markets': { en: 'Markets', de: 'Märkte' },
  'mk.index': { en: 'Benchmark index', de: 'Leitindex' },
  'mk.year': { en: '1 year', de: '1 Jahr' },
  'mk.range52': { en: '52-week range', de: '52-Wochen-Spanne' },
  'mk.companies': { en: 'Largest listed companies', de: 'Größte börsennotierte Unternehmen' },
  'mk.companiesNote': { en: 'Tap a company for its chart, news and an AI note.', de: 'Unternehmen antippen für Chart, News und KI-Notiz.' },
  'mk.noCompanies': { en: 'No company list for this market yet — use “Search markets”.', de: 'Noch keine Unternehmensliste – nutze „Märkte durchsuchen“.' },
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
  'mk.ownChart': { en: 'TradingView’s free chart doesn’t cover this exchange; showing the 1-year price instead.', de: 'Der kostenlose TradingView-Chart deckt diese Börse nicht ab; stattdessen der 1-Jahres-Kurs.' },
  // layers
  'layers.title': { en: 'Live layers', de: 'Live-Ebenen' },
  'layers.shipsBaltic': { en: 'Ships: the worldwide feed (Open Waters AIS) is not responding. Only the Baltic Sea feed is live, so few ships are shown.', de: 'Schiffe: Der weltweite Feed (Open Waters AIS) antwortet nicht. Nur der Ostsee-Feed ist live, daher werden nur wenige Schiffe gezeigt.' },
  'layer.aircraft': { en: 'Military aircraft', de: 'Militärflugzeuge' },
  'layer.ships': { en: 'Ships: military + war zones', de: 'Schiffe: Militär + Krisengebiete' },
  'layer.chokepoints': { en: 'Chokepoints', de: 'Meerengen' },
  'layer.cyber': { en: 'Ransomware victims', de: 'Ransomware-Opfer' },
  'layer.aircraft.src': { en: 'adsb.lol (ODbL) + adsb.fi · aircraft broadcasting ADS-B, refreshed every 2–4 minutes', de: 'adsb.lol (ODbL) + adsb.fi · ADS-B-Sender, alle 2–4 Minuten' },
  'layers.flightsCredit': { en: 'Aircraft data:', de: 'Flugdaten:' },
  'layer.ships.src': { en: 'AIS: Open Waters AIS (openwaters.io/ais) · AISHub contributors · Fintraffic/digitraffic.fi (CC BY 4.0) · Kystverket (NLOD 2.0) · contains information from the Open Waters AIS volunteer database (ODbL). Military vessels (AIS type “military”, or named “WARSHIP”) and coast-guard vessels of 30 m or more worldwide, plus every vessel in the zones above, except those moored in port. Only ships that switch on AIS appear; coastal receivers only, ~1–5 min behind, no coverage on the open ocean, in the southern Red Sea, at Bab el-Mandeb or in the Sea of Azov.', de: 'AIS: Open Waters AIS (openwaters.io/ais) · AISHub-Beitragende · Fintraffic/digitraffic.fi (CC BY 4.0) · Kystverket (NLOD 2.0) · enthält Informationen aus der Freiwilligen-Datenbank von Open Waters AIS (ODbL). Militärschiffe (AIS-Typ „Militär“ oder Name „WARSHIP“) und Küstenwachschiffe ab 30 m weltweit, dazu alle Schiffe in den Gebieten oben, außer denen, die im Hafen liegen. Nur Schiffe mit eingeschaltetem AIS; nur Küstenempfänger, ~1–5 Min. Verzögerung, keine Abdeckung auf offener See, im südlichen Roten Meer, in Bab al-Mandab und im Asowschen Meer.' },
  'layer.chokepoints.src': { en: 'Risk = highest threat score of the bordering countries', de: 'Risiko = höchster Bedrohungswert der Anrainer' },
  'layer.cyber.src': { en: 'ransomware.live · leak-site posts, last 30 days', de: 'ransomware.live · Leak-Seiten, 30 Tage' },
  'ld.type': { en: 'Type', de: 'Typ' },
  'ld.reg': { en: 'Registration', de: 'Kennung' },
  'ld.alt': { en: 'Altitude', de: 'Höhe' },
  'ld.ground': { en: 'on ground', de: 'am Boden' },
  'ld.speed': { en: 'Speed', de: 'Geschw.' },
  'ld.heading': { en: 'Heading', de: 'Kurs' },
  'ld.lost': { en: 'Lost contact: no longer in the latest feed (landed, out of range or transponder off).', de: 'Kontakt verloren: nicht mehr in den aktuellen Daten (gelandet, außer Reichweite oder Transponder aus).' },
  'ld.kind': { en: 'Vessel type', de: 'Schiffstyp' },
  'ld.flag': { en: 'Flag', de: 'Flagge' },
  'ld.shipHeading': { en: 'Heading', de: 'Steuerkurs' },
  'ld.course': { en: 'Course over ground', de: 'Kurs über Grund' },
  'lg.title': { en: 'Legend', de: 'Legende' },
  'lg.shipOther': { en: 'Other (passenger, fishing, unknown)', de: 'Sonstige (Passagier, Fischerei, unbekannt)' },
  'lg.noHeading': { en: 'Round mark: heading unknown', de: 'Runde Markierung: Kurs unbekannt' },
  'lg.plane.large': { en: 'Jet transport, tanker or airliner', de: 'Strahltransporter, Tanker oder Verkehrsflugzeug' },
  'lg.plane.prop': { en: 'Turboprop, trainer or drone', de: 'Turboprop, Schulflugzeug oder Drohne' },
  'lg.plane.fast': { en: 'Fighter or jet trainer', de: 'Kampfjet oder Strahltrainer' },
  'lg.plane.heli': { en: 'Helicopter', de: 'Hubschrauber' },
  'lg.zones': { en: 'Every vessel not moored in port is shown in these conflict and war-risk zones (colour = risk):', de: 'Alle Schiffe außerhalb der Häfen werden in diesen Konflikt- und Kriegsrisikogebieten gezeigt (Farbe = Risiko):' },
  'lg.zonesIdle': { en: 'Shown once their risk reaches 40:', de: 'Gezeigt ab Risiko 40:' },
  'lg.inPort': { en: 'Not shown: {n} vessels moored in port.', de: 'Nicht gezeigt: {n} Schiffe, die im Hafen liegen.' },
  'lg.worldwide': { en: 'Elsewhere only military and coast-guard vessels are shown.', de: 'Sonst nur Militär- und Küstenwachschiffe.' },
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
  'ship.lawenf': { en: 'Coast guard / law enforcement', de: 'Küstenwache / Polizei' },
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
  'cy.victims30': { en: '{n} {n:victim|victims} · 30d', de: '{n} Opfer · 30 T.' },
  'cy.ransomUse': { en: 'used by ransomware', de: 'von Ransomware genutzt' },
  'cy.groups': { en: 'Most active gangs', de: 'Aktivste Gruppen' },
  'cy.kevNote': { en: 'Newest flaws CISA confirms are exploited in the wild.', de: 'Neueste Lücken, die laut CISA aktiv ausgenutzt werden.' },
  // alerts, source health, chrome
  'tension.aria': { en: 'World tension {score} of 100, {label}. Open the breakdown.', de: 'Weltspannung {score} von 100, {label}. Aufschlüsselung öffnen.' },
  'tension.ariaLoading': { en: 'World tension loading', de: 'Weltspannung wird geladen' },
  'hs.aria': { en: 'Source health: {label}', de: 'Quellenstatus: {label}' },
  'hs.allLive': { en: 'All systems live', de: 'Alle Systeme live' },
  'hs.down': { en: 'Sources down', de: 'Quellen ausgefallen' },
  'hs.degraded': { en: '{n} of {total} {total:source|sources} degraded', de: '{n} von {total} {total:Quelle|Quellen} eingeschränkt' },
  'hs.checking': { en: 'Checking…', de: 'Wird geprüft…' },
  'hs.updated': { en: 'Updated {ago}', de: 'Aktualisiert {ago}' },
  'hs.refreshing': { en: 'refreshing…', de: 'wird aktualisiert…' },
  'hs.Operational': { en: 'Operational', de: 'In Betrieb' },
  'hs.Limited': { en: 'Limited', de: 'Eingeschränkt' },
  'hs.Unavailable': { en: 'Unavailable', de: 'Nicht verfügbar' },
  'hs.Fallback': { en: 'Fallback', de: 'Ersatzquelle' },
  'hs.Disabled': { en: 'Disabled', de: 'Deaktiviert' },
  'hs.Loaded': { en: 'Loaded', de: 'Geladen' },
  'hs.Starting': { en: 'Starting', de: 'Startet' },
  'hs.rss': { en: 'Publisher RSS', de: 'RSS der Verlage' },
  'hs.news': { en: 'News', de: 'Nachrichten' },
  'hs.policy': { en: 'Policy', de: 'Politik' },
  'hs.policySrc': { en: 'Legislative feeds', de: 'Gesetzgebungs-Feeds' },
  'hs.instability': { en: 'Instability', de: 'Instabilität' },
  'hs.economics': { en: 'Economics', de: 'Wirtschaft' },
  'hs.ai': { en: 'AI Analysis', de: 'KI-Analyse' },
  'hs.hazards': { en: 'Hazards', de: 'Gefahren' },
  'hs.gdacs': { en: 'GDACS alerts', de: 'GDACS-Warnungen' },
  'hs.ucdp': { en: 'Conflict history', de: 'Konfliktverlauf' },
  'hs.threat': { en: 'Threat score', de: 'Bedrohungswert' },
  'top.intro': { en: 'Back to intro', de: 'Zurück zur Startseite' },
  'top.mode': { en: 'Mode', de: 'Modus' },
  'top.lang': { en: 'Language', de: 'Sprache' },
  'ui.retry': { en: 'Try again', de: 'Erneut versuchen' },
  'ui.close': { en: 'Close', de: 'Schließen' },
  'globe.zoomIn': { en: 'Zoom in', de: 'Vergrößern' },
  'globe.zoomOut': { en: 'Zoom out', de: 'Verkleinern' },
  'globe.zoomReset': { en: 'Reset zoom', de: 'Zoom zurücksetzen' },
  'cp.panelAria': { en: '{name} country panel', de: 'Länderbereich {name}' },
  'cp.noChambers': { en: 'No chamber data.', de: 'Keine Kammerdaten.' },
  'cp.srcWikidata': { en: 'Source: Wikidata', de: 'Quelle: Wikidata' },
  'cp.srcEconomy': { en: 'Sources: World Bank, open.er-api.com', de: 'Quellen: Weltbank, open.er-api.com' },
  'cp.usesUsd': { en: 'uses the US dollar', de: 'nutzt den US-Dollar' },
  'cp.noData': { en: 'no data from {src}', de: 'keine Daten von {src}' },
  'cp.notNow': { en: '{src} isn’t answering', de: '{src} antwortet nicht' },
  'cp.wb': { en: 'The World Bank', de: 'Die Weltbank' },
  'cp.wbOf': { en: 'the World Bank', de: 'der Weltbank' },
  'cp.partFail': { en: 'Some figures couldn’t be loaded.', de: 'Einige Angaben konnten nicht geladen werden.' },
  'cp.noWeather': { en: 'No weather reading right now.', de: 'Derzeit kein Wetterwert.' },
  'cp.parliament': { en: 'Parliament', de: 'Parlament' },
  'cp.dirs': { en: 'N NE E SE S SW W NW', de: 'N NO O SO S SW W NW' },
  'cv.enOnly': { en: 'The editorial notes in this dossier are only available in English.', de: 'Die redaktionellen Texte in diesem Dossier gibt es nur auf Englisch.' },
  'in.global': { en: 'Global', de: 'Global' },
  'in.monitor': { en: 'World Monitor', de: 'Weltmonitor' },
  'in.head1': { en: 'The world,', de: 'Die Welt,' },
  'in.head2': { en: 'continuously watched.', de: 'ständig im Blick.' },
  'in.sub': { en: 'Every country, every flashpoint — news, government, threat levels and markets, scored and surfaced the moment they move.', de: 'Jedes Land, jeder Krisenherd – Nachrichten, Regierungen, Bedrohungslage und Märkte, bewertet und angezeigt, sobald sich etwas bewegt.' },
  'in.enter': { en: 'Enter the monitor', de: 'Zum Monitor' },
  'in.theme': { en: 'Switch between light and dark', de: 'Zwischen hell und dunkel wechseln' },
  'cp.live': { en: 'LIVE', de: 'LIVE' },
  'toast.noProfile': { en: 'No detailed profile yet — limited intelligence', de: 'Noch kein ausführliches Profil – begrenzte Informationen' },
  // my list + news detail
  'ml.sub': { en: 'Saved bookmarks & high-priority intelligence', de: 'Gespeicherte Lesezeichen & Meldungen mit hoher Priorität' },
  'ml.prio': { en: 'High Priority', de: 'Hohe Priorität' },
  'ml.bookmarks': { en: 'Bookmarks', de: 'Lesezeichen' },
  'ml.noPrio': { en: 'Nothing flagged yet. Open an item and tap {b}.', de: 'Noch nichts markiert. Meldung öffnen und {b} antippen.' },
  'ml.noSaved': { en: 'No bookmarks yet. Open an item and tap {b}.', de: 'Noch keine Lesezeichen. Meldung öffnen und {b} antippen.' },
  'nm.strategic': { en: 'Strategic', de: 'Strategisch' },
  'nm.relevance': { en: 'Relevance', de: 'Relevanz' },
  'nm.deal': { en: 'Deal', de: 'Deal' },
  'nm.risk': { en: 'Risk', de: 'Risiko' },
  'nm.market': { en: 'Market', de: 'Markt' },
  // in-page reader popup
  'rd.back': { en: 'Back', de: 'Zurück' },
  'rd.excerpt': { en: 'Excerpt from the source', de: 'Auszug aus der Quelle' },
  'rd.ai': { en: 'AI-generated summary', de: 'KI-erstellte Zusammenfassung' },
  'rd.noExcerpt': { en: 'The feed only carries this headline, without an excerpt.', de: 'Der Feed enthält nur diese Schlagzeile, ohne Auszug.' },
  'rd.outlets': { en: 'Also reported by', de: 'Auch berichtet von' },
  'rd.address': { en: 'Source address', de: 'Adresse der Quelle' },
  'rd.copy': { en: 'Copy', de: 'Kopieren' },
  'rd.copied': { en: 'Copied', de: 'Kopiert' },
  'rd.copyFail': { en: 'Couldn’t copy', de: 'Nicht kopiert' },
  'rd.read': { en: 'Read here', de: 'Hier lesen' },
  'rd.show': { en: 'Show the page here', de: 'Seite hier anzeigen' },
  'rd.checking': { en: 'Checking whether the page can be shown here…', de: 'Es wird geprüft, ob die Seite hier gezeigt werden kann…' },
  'rd.blocked': { en: '{src} doesn’t allow its page to be shown inside other sites.', de: '{src} erlaubt nicht, dass die Seite in anderen Websites angezeigt wird.' },
  'rd.unknown': { en: '{src} didn’t answer our check, so the page can’t be shown here.', de: '{src} hat auf unsere Prüfung nicht geantwortet, daher kann die Seite hier nicht gezeigt werden.' },
  'rd.frameNote': { en: 'Page by {src}. If it stays empty, the site blocks this view.', de: 'Seite von {src}. Bleibt sie leer, blockiert die Website diese Ansicht.' },
  'rd.summary': { en: 'Back to summary', de: 'Zur Übersicht' },
  // on-screen keyboard
  'kb.title': { en: 'On-screen keyboard', de: 'Bildschirmtastatur' },
  'kb.auto': { en: 'Automatic (touch only)', de: 'Automatisch (nur bei Touch)' },
  'kb.on': { en: 'Always on', de: 'Immer an' },
  'kb.off': { en: 'Off', de: 'Aus' },
  'kb.space': { en: 'Space', de: 'Leerzeichen' },
  'kb.back': { en: 'Backspace', de: 'Löschen' },
  'kb.enter': { en: 'Enter', de: 'Eingabe' },
  'kb.shift': { en: 'Shift', de: 'Umschalt' },
  'kb.hide': { en: 'Hide keyboard', de: 'Tastatur ausblenden' },
  'kb.left': { en: 'Cursor left', de: 'Cursor nach links' },
  'kb.right': { en: 'Cursor right', de: 'Cursor nach rechts' },
  'kb.letters': { en: 'Letters', de: 'Buchstaben' },
  'kb.symbols': { en: 'Numbers and symbols', de: 'Zahlen und Zeichen' },
  'nm.published': { en: 'published {d}', de: 'veröffentlicht {d}' },
  'nm.retrieved': { en: 'retrieved {d}', de: 'abgerufen {d}' },
  'nm.via': { en: 'via {p}', de: 'über {p}' },
  'nm.ai': { en: 'AI-generated summary and analysis, from {basis}{model}. It can be wrong — check the source.', de: 'KI-erstellte Zusammenfassung und Analyse, aus {basis}{model}. Sie kann falsch sein – Quelle prüfen.' },
  'nm.basisArticle': { en: 'the article text', de: 'dem Artikeltext' },
  'nm.basisSummary': { en: 'the publisher’s summary', de: 'der Zusammenfassung des Verlags' },
  'nm.detail': { en: 'Full Detail', de: 'Details' },
  'nm.why': { en: 'Why This Matters', de: 'Warum das wichtig ist' },
  'nm.opp': { en: 'Possible Opportunity', de: 'Mögliche Chance' },
  'nm.risk2': { en: 'Possible Risk', de: 'Mögliches Risiko' },
  'nm.action': { en: 'Recommended Action', de: 'Empfohlene Maßnahme' },
  'nm.sectors': { en: 'Related Sectors', de: 'Betroffene Branchen' },
  'nm.related': { en: 'Related Countries & Intelligence', de: 'Verwandte Länder & Meldungen' },
  'nm.tracked': { en: 'Tracked', de: 'Beobachtet' },
  'nm.saved': { en: '★ Saved', de: '★ Gespeichert' },
  'nm.save': { en: '☆ Save / Bookmark', de: '☆ Speichern / Merken' },
  'nm.flagged': { en: '● Flagged High Priority', de: '● Hohe Priorität markiert' },
  'nm.flag': { en: '○ Mark High Priority', de: '○ Hohe Priorität markieren' },
  'time.justNow': { en: 'just now', de: 'gerade eben' },
  'time.m': { en: '{n}m ago', de: 'vor {n} Min.' },
  'time.h': { en: '{n}h ago', de: 'vor {n} Std.' },
  'time.d': { en: '{n}d ago', de: 'vor {n} T.' },
  // country dossier (CountryView)
  'cv.snapSub': { en: 'Headline indicators · World Bank Open Data', de: 'Kernindikatoren · Weltbank Open Data' },
  'cv.wb': { en: 'World Bank', de: 'Weltbank' },
  'cv.wbYear': { en: 'World Bank · {year}', de: 'Weltbank · {year}' },
  'cv.illustrative': { en: 'Illustrative — editorial notes, not sourced data', de: 'Illustrativ — redaktionelle Notizen, keine belegten Daten' },
  // what changed today (ChangesDigest)
  'chg.btn': { en: 'Today', de: 'Heute' },
  'chg.btnAria': { en: 'What changed today: {n} {n:change|changes} in threat level', de: 'Was sich heute geändert hat: {n} {n:Änderung|Änderungen} der Bedrohungsstufe' },
  'chg.title': { en: 'What changed today', de: 'Was sich heute geändert hat' },
  'chg.sub': { en: 'Compared with {ago} · from the app’s threat scores and events', de: 'Verglichen mit {ago} · aus den Bedrohungswerten und Ereignissen der App' },
  'chg.subToday': { en: 'Last 24 hours · from the app’s threat scores and events', de: 'Letzte 24 Stunden · aus den Bedrohungswerten und Ereignissen der App' },
  'chg.loading': { en: 'Loading the digest…', de: 'Übersicht wird geladen…' },
  'chg.error': { en: 'Couldn’t load the digest. Try again in a moment.', de: 'Übersicht konnte nicht geladen werden. Bitte gleich erneut versuchen.' },
  'chg.building': { en: 'The score baseline builds up over the first day: score changes appear once an hourly snapshot is old enough. New events are listed already.', de: 'Die Vergleichsbasis baut sich über den ersten Tag auf: Wertänderungen erscheinen, sobald ein stündlicher Schnappschuss alt genug ist. Neue Ereignisse stehen schon hier.' },
  'chg.partial': { en: 'Baseline still building over the first day: score changes are against {ago}, not a full 24 hours.', de: 'Die Vergleichsbasis baut sich noch auf: Wertänderungen beziehen sich auf {ago}, nicht auf volle 24 Stunden.' },
  'chg.newlyHigh': { en: 'Now High or Severe', de: 'Jetzt Hoch oder Kritisch' },
  'chg.bandUp': { en: 'Up a level', de: 'Eine Stufe höher' },
  'chg.bandDown': { en: 'Down a level', de: 'Eine Stufe niedriger' },
  'chg.movers': { en: 'Biggest score changes', de: 'Größte Wertänderungen' },
  'chg.floors': { en: 'New war floors', de: 'Neue Kriegsuntergrenzen' },
  'chg.floorLine': { en: 'UCDP war-level violence and a direct attack this week: score at least {floor}', de: 'UCDP-Gewalt auf Kriegsniveau und ein direkter Angriff diese Woche: Wert mindestens {floor}' },
  'chg.events': { en: 'Notable new events', de: 'Wichtige neue Ereignisse' },
  'chg.deesc': { en: 'Ceasefires & de-escalation', de: 'Waffenruhen & Deeskalation' },
  'chg.ch.conflict': { en: 'Attack / fighting', de: 'Angriff / Kämpfe' },
  'chg.ch.hazard': { en: 'Disaster', de: 'Katastrophe' },
  'chg.ch.unrest': { en: 'Unrest', de: 'Unruhen' },
  'chg.ch.deescalation': { en: 'De-escalation', de: 'Deeskalation' },
  'chg.deaths': { en: '{nf} {n:death|deaths} reported', de: '{nf} {n:Toter|Tote} gemeldet' },
  'chg.driver': { en: 'mostly {part} {pts}', de: 'vor allem {part} {pts}' },
  'chg.ariaUp': { en: 'up {n} {n:point|points}', de: '{n} {n:Punkt|Punkte} höher' },
  'chg.ariaDown': { en: 'down {n} {n:point|points}', de: '{n} {n:Punkt|Punkte} niedriger' },
  'chg.openCountry': { en: 'Open {name}', de: '{name} öffnen' },
  'chg.published': { en: 'Published', de: 'Veröffentlicht' },
  'chg.retrieved': { en: 'retrieved', de: 'abgerufen' },
  'chg.quiet': { en: 'No country changed level and no major new event in the last day.', de: 'Kein Land hat die Stufe gewechselt, kein großes neues Ereignis am letzten Tag.' },
  'chg.noEvents': { en: 'No major new events yet.', de: 'Noch keine großen neuen Ereignisse.' },
  'chg.ai': { en: 'AI-generated', de: 'KI-generiert' },
  'chg.aiAria': { en: 'AI-generated summary of the items below', de: 'KI-generierte Zusammenfassung der Einträge unten' },
  'chg.aiWriting': { en: 'Writing a short summary of the items below…', de: 'Kurze Zusammenfassung der Einträge unten wird geschrieben…' },
  'chg.aiFrom': { en: 'Based on:', de: 'Grundlage:' },
  'chg.aiNote': { en: 'Written by an AI only from the items listed below; check the linked sources.', de: 'Von einer KI nur aus den unten gelisteten Einträgen geschrieben; bitte die verlinkten Quellen prüfen.' },
  'chg.foot': {
    en: 'Score changes compare the current threat scores ({method}) with an hourly snapshot from about 24 hours ago. Events are stories first reported in the last 24 hours, grouped per incident; tolls are as reported in headlines.',
    de: 'Wertänderungen vergleichen die aktuellen Bedrohungswerte ({method}) mit einem stündlichen Schnappschuss von vor etwa 24 Stunden. Ereignisse sind Meldungen der letzten 24 Stunden, je Vorfall gebündelt; Opferzahlen wie in den Schlagzeilen gemeldet.',
  },
} as const;

export type StringKey = keyof typeof STRINGS;

type Vars = Record<string, string | number>;
/** `{n:one|other}` picks the singular when the variable `n` is exactly 1. */
const PLURAL = /\{(\w+):([^|{}]*)\|([^{}]*)\}/g;

function fill(s: string, vars: Vars | undefined, fmt: (v: string | number) => string = String): string {
  if (!vars) return s;
  s = s.replace(PLURAL, (m, k: string, one: string, other: string) => (k in vars ? (Number(vars[k]) === 1 ? one : other) : m));
  for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(fmt(v));
  return s;
}

/** A string in the given language, for code outside React (e.g. the globe's canvas labels). */
// eslint-disable-next-line react-refresh/only-export-components
export function translate(lang: Lang, key: StringKey, vars?: Vars): string {
  return fill(STRINGS[key]?.[lang] ?? STRINGS[key]?.en ?? key, vars);
}

// The active language, kept in step with LangProvider so plain helpers
// (price formatting in services/markets) follow it without a hook.
let activeLang: Lang = 'en';
/** BCP 47 locale for number/date formatting in the active language. */
// eslint-disable-next-line react-refresh/only-export-components
export const appLocale = () => (activeLang === 'de' ? 'de-DE' : 'en-GB');

/** A translatable server message (see the API contract: score `lines` / `noteMsgs`). */
export interface Msg {
  k: string;
  v?: Record<string, string | number>;
}

interface LangValue {
  lang: Lang;
  setLang: (l: Lang) => void;
  t: (key: StringKey, vars?: Vars) => string;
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
    activeLang = lang;
    const t = (key: StringKey, vars?: Vars) => translate(lang, key, vars);
    const locale = appLocale();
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
      return fill(entry[lang] ?? entry.en, msg.v ?? {}, fmtVal);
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
