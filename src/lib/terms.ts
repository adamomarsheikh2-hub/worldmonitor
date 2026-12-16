// German for the fixed English vocabulary that reaches the UI as data: news
// categories, actions, sectors, policy types, instrument names, regions, and the
// text of the deals & investment views. Keyed by the English text; anything not
// listed (headlines, names) is returned unchanged. UI strings with variables
// live in src/i18n.tsx.
import { useCallback } from 'react';
import { useLang } from '../i18n';
import { useWorld } from '../state/WorldContext';

const DE: Record<string, string> = {
  // news categories and types
  Investment: 'Investition', Finance: 'Finanzen', 'M&A': 'Fusionen & Übernahmen', Trade: 'Handel', Partnership: 'Partnerschaft',
  IPO: 'Börsengang', AI: 'KI', Update: 'Aktuelles', General: 'Allgemein', Conflict: 'Konflikt', Policy: 'Politik', Crisis: 'Krise',
  Energy: 'Energie', Tourism: 'Tourismus', Logistics: 'Logistik', 'Real Estate': 'Immobilien', Defense: 'Verteidigung', Defence: 'Verteidigung',
  'Food Security': 'Ernährungssicherheit', Technology: 'Technologie', Healthcare: 'Gesundheit', Infrastructure: 'Infrastruktur', World: 'Welt',
  // suggested actions and levels
  Invest: 'Investieren', Allocate: 'Mittel zuweisen', Monitor: 'Beobachten', Partner: 'Kooperieren', Contact: 'Kontakt aufnehmen',
  'Urgent Review': 'Dringend prüfen', Avoid: 'Meiden', High: 'Hoch', Medium: 'Mittel', Low: 'Niedrig', Critical: 'Kritisch',
  'High Opportunity': 'Hohe Chancen', Moderate: 'Mittel', Dormant: 'Ruhend',
  // instruments
  'Shanghai Comp.': 'Shanghai Composite', 'US Dollar Index': 'US-Dollar-Index', 'Brent crude': 'Rohöl Brent', 'WTI crude': 'Rohöl WTI',
  'Natural gas': 'Erdgas', Gold: 'Gold', Silver: 'Silber', Copper: 'Kupfer', Wheat: 'Weizen', 'VIX (volatility)': 'VIX (Volatilität)',
  'US 10Y yield': 'US-Rendite 10 J.',
  // regions
  'Middle East': 'Naher Osten', 'Asia-Pacific': 'Asien-Pazifik', 'North America': 'Nordamerika', 'Latin America': 'Lateinamerika',
  Africa: 'Afrika', Americas: 'Amerika', Asia: 'Asien', Europe: 'Europa', Oceania: 'Ozeanien', Antarctic: 'Antarktis',
  Caribbean: 'Karibik', 'Southern Asia': 'Südasien', 'Middle Africa': 'Zentralafrika', 'Northern Europe': 'Nordeuropa',
  'Southeast Europe': 'Südosteuropa', 'Southern Europe': 'Südeuropa', 'Western Asia': 'Westasien', 'South America': 'Südamerika',
  Polynesia: 'Polynesien', 'Australia and New Zealand': 'Australien und Neuseeland', 'Central Europe': 'Mitteleuropa',
  'Eastern Africa': 'Ostafrika', 'Western Europe': 'Westeuropa', 'Western Africa': 'Westafrika', 'Eastern Europe': 'Osteuropa',
  'Central America': 'Mittelamerika', 'South-Eastern Asia': 'Südostasien', 'Southern Africa': 'Südliches Afrika', 'Eastern Asia': 'Ostasien',
  'Northern Africa': 'Nordafrika', Melanesia: 'Melanesien', Micronesia: 'Mikronesien', 'Central Asia': 'Zentralasien',
  // exchanges
  Munich: 'München', Hanover: 'Hannover', Milan: 'Mailand', Copenhagen: 'Kopenhagen', Vienna: 'Wien', Warsaw: 'Warschau', Athens: 'Athen',
  Prague: 'Prag', Bucharest: 'Bukarest', Lisbon: 'Lissabon', Cairo: 'Kairo', Tokyo: 'Tokio', 'Hong Kong': 'Hongkong', Mexico: 'Mexiko',
  Egypt: 'Ägypten', 'Euronext Brussels': 'Euronext Brüssel', 'Euronext Lisbon': 'Euronext Lissabon', Singapore: 'Singapur', Jakarta: 'Jakarta',
  'Saudi Exchange': 'Saudi-Arabien (Tadawul)', 'NSE India': 'NSE Indien', 'BSE India': 'BSE Indien',
  // dossier and ransomware sectors
  Strong: 'Stark', Developing: 'Im Aufbau', Emerging: 'Im Entstehen', Active: 'Aktiv',
  'Professional Services': 'Dienstleistungen',
  'Agriculture and Food Production': 'Landwirtschaft und Lebensmittel', 'Government & Defense': 'Staat & Verteidigung',
  'Public Sector': 'Öffentlicher Sektor',
  'Transportation/Logistics': 'Verkehr & Logistik', 'Hospitality and Tourism': 'Gastgewerbe & Tourismus', 'Consumer Services': 'Verbraucherdienste',
  'Healthcare and Public Health': 'Gesundheitswesen', 'Business Services': 'Unternehmensdienste',
  'Financial Services': 'Finanzdienste', Manufacturing: 'Industrie', 'Retail & E-Commerce': 'Handel & E-Commerce',
  Transportation: 'Verkehr', Education: 'Bildung', Construction: 'Bau', Government: 'Behörden', Telecommunication: 'Telekommunikation',
  // world tension
  'Top 10 hotspots by threat score, weighted by the military weight of the states involved.':
    'Die 10 stärksten Krisenherde nach Bedrohungswert, gewichtet nach der militärischen Bedeutung der beteiligten Staaten.',
  'Threat readings for the United States, China and Russia.': 'Bedrohungswerte für die USA, China und Russland.',
  // policy
  'Tax Increase': 'Steuererhöhung', 'Tax Relief': 'Steuererleichterung', 'Capital Control': 'Kapitalverkehrskontrolle', Other: 'Sonstiges',
  'Regulatory Tightening': 'Schärfere Regulierung', Proposed: 'Vorgeschlagen', Committee: 'Im Ausschuss',
  Enacted: 'In Kraft', Unclear: 'Unklar',
  'Capital gains': 'Kapitalerträge', 'Inheritance / estates': 'Erbschaften / Nachlässe', 'Corporate structures': 'Gesellschaftsstrukturen',
  'Non-domiciled residents': 'Non-Doms (Ansässige ohne Steuerdomizil)', 'UHNWI wealth': 'sehr große Vermögen', 'Family offices / trusts': 'Family Offices / Trusts',
  // wealth-flight index
  'policy risk': 'politisches Risiko', 'social sentiment': 'gesellschaftliche Stimmung', 'corporate restructuring': 'Unternehmensumbau',
  'macro instability': 'gesamtwirtschaftliche Instabilität', 'Policy Risk': 'Politisches Risiko', 'Social Sentiment': 'Gesellschaftliche Stimmung',
  'Corporate Restructuring': 'Unternehmensumbau', 'Macro Stability': 'Gesamtwirtschaft',
  'Wealth Flight Vulnerability Index': 'Index der Kapitalflucht-Anfälligkeit', 'vs last cycle': 'ggü. letztem Durchlauf',
  'velocity trigger': 'schneller Anstieg', velocity: 'schneller Anstieg', Structures: 'Rechtsformen', 'Registry watched': 'Beobachtetes Register',
  'Policy Signals · classified': 'Politische Signale · eingeordnet', pass: 'Annahme', 'Domestic Wealth · sector mix': 'Inländisches Vermögen · Branchenmix',
  'Family Offices': 'Family Offices', Foundations: 'Stiftungen', 'ADGM Foundations': 'ADGM-Stiftungen', 'Corporate Vehicles': 'Gesellschaftsvehikel',
  'Offshore Trusts': 'Offshore-Trusts', 'Corporate Structures': 'Gesellschaftsstrukturen', 'Flat-tax regime': 'Pauschalsteuer-Regelung',
  'Fund Domiciliation': 'Fondsdomizilierung', 'Holding Companies': 'Holdinggesellschaften', 'Holding Companies (BV)': 'Holdinggesellschaften (BV)',
  'UBO Register': 'UBO-Register', 'Asia-Pacific Holdings': 'Asien-Pazifik-Holdings', 'Single Family Offices': 'Single Family Offices',
  // country dossier
  '← Back': '← Zurück', Monitoring: 'Beobachtung', 'flight risk': 'Kapitalflucht-Risiko',
  'News Relevance Score · 0–100': 'Nachrichten-Relevanz · 0–100', 'WFVI · Wealth-Flight Vulnerability': 'WFVI · Kapitalflucht-Anfälligkeit',
  Opportunities: 'Chancen', 'Live Market Signals': 'Aktuelle Marktsignale', 'Financial Centre Intelligence': 'Finanzplatz-Meldungen',
  'Market Snapshot': 'Marktüberblick', 'Relationship Intelligence': 'Beziehungen', Companies: 'Unternehmen', 'Asset Managers': 'Vermögensverwalter',
  'Hedge Funds': 'Hedgefonds', 'Private Equity Firms': 'Private-Equity-Firmen', 'Venture Capital Firms': 'Wagniskapitalgeber',
  'Digital Asset Companies': 'Digital-Asset-Unternehmen', 'AI Companies': 'KI-Unternehmen', 'FinTech Companies': 'Fintech-Unternehmen',
  'High-Growth Companies': 'Wachstumsunternehmen', 'Highest-conviction targets in': 'Aussichtsreichste Ziele:',
  'Showing 5 of 20 ranked entries · full list in dossier': '5 von 20 Einträgen · vollständige Liste im Dossier',
  'Real-time capital, corporate and wealth-movement events': 'Kapital-, Unternehmens- und Vermögensbewegungen in Echtzeit',
  'No market signals in the current window — see the Wealth-Flight panel above for the live WFVI read.':
    'Keine Marktsignale im aktuellen Zeitraum – der aktuelle WFVI-Wert steht im Bereich oben.',
  'Regulatory, tax and policy developments shaping the centre': 'Regulierung, Steuern und Politik am Finanzplatz',
  'No regulatory items in the current window — the classified policy signals appear in the Wealth-Flight panel above.':
    'Keine Regulierungsmeldungen im aktuellen Zeitraum – eingeordnete politische Signale stehen im Bereich oben.',
  'Engagement history and recommended next moves': 'Bisherige Kontakte und empfohlene nächste Schritte', 'Engagement Status': 'Kontaktstand',
  'Existing Relationships': 'Bestehende Beziehungen', 'Previous Chairman Visits': 'Frühere Besuche des Vorsitzenden',
  'Previous Meetings': 'Frühere Treffen', 'MOUs Signed': 'Unterzeichnete Absichtserklärungen',
  'Recommended Next Engagements': 'Empfohlene nächste Kontakte', Recommended: 'Empfohlen',
  'Recent Agreements & Diplomatic Activity': 'Aktuelle Abkommen & diplomatische Aktivität',
  'No agreements reported in the current news window.': 'Keine Abkommen im aktuellen Nachrichtenzeitraum.',
  GDP: 'BIP', 'GDP Growth': 'BIP-Wachstum', 'FDI Inflow': 'Zufluss ausl. Direktinvestitionen', 'Key Sectors': 'Schlüsselbranchen',
  'Energy, AI, logistics, tourism, real estate, defense, finance and food security':
    'Energie, KI, Logistik, Tourismus, Immobilien, Verteidigung, Finanzen und Ernährungssicherheit',
  // intelligence view
  Intelligence: 'Lagebild', 'WFVI live scoring · alerts · policy passage': 'WFVI live · Warnungen · Gesetzesvorhaben', jurisdictions: 'Länder',
  'High / Critical': 'Hoch / Kritisch', 'Active Alerts': 'Aktive Warnungen', 'Last refresh': 'Letzte Aktualisierung',
  'Search countries…': 'Länder suchen…', 'Clear search': 'Suche leeren', All: 'Alle', 'In Alert': 'Mit Warnung',
  'Tier 1': 'Stufe 1', 'Tier 2': 'Stufe 2', 'Tier 3': 'Stufe 3', match: 'Treffer',
  'Tier 0 — Gulf Inflow Hub': 'Stufe 0 – Zuflusszentrum am Golf', 'Tier 1 — Primary Outflow Markets': 'Stufe 1 – Wichtigste Abflussmärkte',
  'Tier 2 — Competitor Hubs': 'Stufe 2 – Konkurrierende Finanzplätze',
  'Acquiring global intelligence — the first ingest cycle is running. Live WFVI, alerts and policy predictions will populate within a minute.':
    'Daten werden geladen – der erste Durchlauf läuft. WFVI, Warnungen und Gesetzesvorhaben erscheinen in etwa einer Minute.',
  'Alert Board': 'Warnungen', 'WFVI threshold + velocity triggers': 'WFVI-Schwellen und schnelle Anstiege',
  'Wealth Flight Vulnerability Index — by target-market tier': 'Index der Kapitalflucht-Anfälligkeit – nach Marktstufe',
  '0.40 Policy · 0.25 Social · 0.20 Corporate · 0.15 Macro': '0,40 Politik · 0,25 Stimmung · 0,20 Unternehmen · 0,15 Gesamtwirtschaft',
  'No jurisdictions match the current filter.': 'Kein Land passt zum aktuellen Filter.', 'Policy Passage Prediction': 'Gesetzesvorhaben',
  'Likelihood pending wealth policy is enacted': 'Wahrscheinlichkeit, dass anhängige Vorhaben in Kraft treten',
  'No pending policy of note.': 'Keine nennenswerten Vorhaben.', 'Est.': 'Voraussichtlich',
  'No active alerts — all monitored markets at baseline.': 'Keine aktiven Warnungen – alle beobachteten Märkte auf Normalniveau.',
  'Trend builds up over days': 'Verlauf entsteht über mehrere Tage', 'recorded daily readings': 'aufgezeichnete Tageswerte',
};

/** German for one fixed English term, or for "AI / Trade" style pairs. */
function german(s: string): string {
  if (DE[s]) return DE[s];
  const low = Object.keys(DE).find((k) => k.toLowerCase() === s.toLowerCase());
  if (low) return DE[low];
  if (s.includes(' / ')) return s.split(' / ').map((p) => DE[p] ?? p).join(' / ');
  const spots = s.match(/^(\d+) countries at High or Severe threat right now\.$/);
  if (spots) return `Derzeit ${spots[1]} ${spots[1] === '1' ? 'Land' : 'Länder'} mit hoher oder schwerer Bedrohung.`;
  const tier = s.match(/^Tier (\d) — (.+)$/);
  if (tier) return `Stufe ${tier[1]} – ${DE[tier[2]] ?? tier[2]}`;
  return s;
}

export function useTerm(): (english: string) => string {
  const { lang } = useLang();
  return useCallback((s: string) => (lang === 'de' ? german(s) : s), [lang]);
}

/** Display name for a country given by its English name (as news items carry it). */
export function useCountryName(): (english: string) => string {
  const { lang, cname } = useLang();
  const { isoForName, byIso3 } = useWorld();
  return useCallback(
    (name: string) => {
      if (lang !== 'de') return name;
      const iso = isoForName(name);
      return iso && byIso3[iso] ? cname(byIso3[iso], name) : german(name);
    },
    [lang, cname, isoForName, byIso3],
  );
}

/** The server's one-line WFVI explanation (server/src/lib/wfvi.ts buildJustification), in the UI language. */
export function useWfviText(): (text: string, country: string) => string {
  const { lang } = useLang();
  const country$ = useCountryName();
  return useCallback(
    (text: string, country: string) => {
      if (lang !== 'de') return text;
      const m = text.match(/^.+? (?:is stable|flight risk is (\w+)) — driven by (.+)\.$/);
      if (!m) return text;
      const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
      const lead = m[1]
        ? `${country$(country)}: Kapitalflucht-Risiko ${german(cap(m[1])).toLowerCase()}`
        : `${country$(country)}: stabil`;
      const led = m[2].match(/^(.+) leading at (\d+)$/);
      if (led) return `${lead} – stärkster Faktor: ${german(led[1])} (${led[2]}).`;
      const pol = m[2].match(/^(.+?) \((\w+)\)(?: targeting (.+))?$/);
      if (!pol) return text;
      const type = german(pol[1].replace(/\b\w/g, (c) => c.toUpperCase()));
      return `${lead} – Auslöser: ${type} (${german(cap(pol[2])).toLowerCase()})${pol[3] ? `, betrifft ${german(cap(pol[3]))}` : ''}.`;
    },
    [lang, country$],
  );
}
