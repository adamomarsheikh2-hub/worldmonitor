// One list of news sources in order of trust, used for feed balance, lead
// headlines and "breaking" (docs/providers/news-sources.md is the readable copy).
//   1  wires, public broadcasters and the UN
//   2  established national, regional and international outlets
//   3  specialist, regional and open-source (OSINT) outlets; unlisted outlets rank just below
//   4  state media, government channels, aggregators and reposts
// The tier never changes a threat score (scoring/pipeline.ts RELIABILITY does that).
import { AGGREGATOR } from '../lib/dedupe';

export type Tier = 1 | 2 | 3 | 4;

export interface SourceInfo {
  /** Display name used in the docs. */
  name: string;
  tier: Tier;
  country: string;
  /** Controlled by a government, or a government's or army's own channel. */
  state?: boolean;
  /** Who runs it / slant, for readers. */
  note?: string;
  match: RegExp;
}

const s = (tier: Tier, country: string, name: string, match: RegExp, note?: string, state?: boolean): SourceInfo => ({ tier, country, name, match, note, state });

export const NEWS_SOURCES: SourceInfo[] = [
  // Tier 4 first where a broader pattern below would also match.
  s(4, 'Iran', 'Press TV', /^press ?tv/i, 'Iranian state media', true),
  s(4, 'Iran', 'Tasnim / Mehr / IRNA / Fars', /^(?:tasnim|mehr news|irna|fars news|tehran times)/i, 'Iranian state or semi-official media', true),
  s(4, 'Russia', 'TASS', /^tass(?:\b|$)/i, 'Russian state news agency', true),
  s(4, 'Russia', 'RIA / Sputnik / RT', /^(?:ria novosti|sputnik|rt|rt\.com|russia today)(?:\b|$)/i, 'Russian state media', true),
  s(4, 'China', 'Xinhua / CGTN / China Daily / Global Times', /^(?:xinhua|cgtn|china daily|global times|people'?s daily|ecns)/i, 'Chinese state media', true),
  s(4, 'Ukraine', 'UNITED24 Media', /^united ?24/i, 'Ukrainian government platform', true),
  s(4, 'Turkey', 'Anadolu / TRT World', /^(?:anadolu|aa\.com\.tr|trt world|trt)(?:\b|$)/i, 'Turkish state media', true),
  s(4, 'Various', 'Government news agencies', /^(?:kcna|sana|saudi press agency|spa|wam|petra|azertac|trend news agency|belta|prensa latina|telesur|granma|vietnam\.vn|qna|bna|kuna)(?:\b|$)/i, 'Government news agency', true),
  s(4, 'Israel', 'Israel Defense Forces', /^(?:israel defense forces|idf)(?:\b|$)/i, 'Israeli army channel', true),
  s(4, 'Various', 'Government and military press offices', /(?:ministry of|\(\.gov\)|\.gov(?:\.|$)|\(\.mil\)|^dvids|^white house|^nato$|^centcom)/i, 'Official press office', true),
  s(4, 'Africa', 'allAfrica', /^allafrica/i, 'Reposts African outlets and press releases'),
  s(4, 'Various', 'Reference and repost sites', /^(?:britannica|wikipedia|newsnow|newsbreak|howl\.link|head ?topics|modern ghana|facebook|linkedin|reddit|youtube|x\.com|instagram|substack|medium)/i, 'Repost, social or reference site'),

  // Tier 1
  s(1, 'UK', 'Reuters', /^reuters/i),
  s(1, 'USA', 'Associated Press', /^(?:ap|ap news|associated press|the associated press)$/i),
  s(1, 'France', 'AFP', /^(?:afp|agence france-presse)/i),
  s(1, 'Germany', 'dpa', /^dpa/i),
  s(1, 'UK', 'BBC News', /^bbc/i, 'UK public broadcaster'),
  s(1, 'Germany', 'DW', /^(?:dw|dw\.com|deutsche welle)$/i, 'German public broadcaster'),
  s(1, 'France', 'France 24 / RFI', /^(?:france ?24|rfi|radio france)/i, 'French public broadcaster'),
  s(1, 'Canada', 'CBC News', /^cbc/i, 'Canadian public broadcaster'),
  s(1, 'Australia', 'ABC (Australia)', /^(?:abc news \(australia\)|abc\.net\.au|australian broadcasting)/i, 'Australian public broadcaster'),
  s(1, 'USA', 'NPR / PBS', /^(?:npr|pbs)/i, 'US public broadcaster'),
  s(1, 'Japan', 'NHK / Kyodo', /^(?:nhk|kyodo|japan wire by kyodo)/i, 'Japanese public broadcaster / wire'),
  s(1, 'UN', 'UN News', /^(?:un news|news\.un\.org|reliefweb|ocha|unocha)/i, 'United Nations'),

  // Tier 2
  s(2, 'Qatar', 'Al Jazeera', /^(?:al jazeera|aljazeera)/i, 'Funded by the state of Qatar'),
  s(2, 'UK', 'The Guardian', /^the guardian|^guardian$/i, 'UK newspaper, centre-left'),
  s(2, 'UK', 'Financial Times / The Economist', /^(?:financial times|the economist|ft\.com)/i),
  s(2, 'UK', 'The Independent / The Times / The Telegraph / Sky News', /^(?:the independent|the times$|the telegraph|sky news)/i),
  s(2, 'USA', 'The New York Times / The Washington Post / WSJ', /^(?:the new york times|the washington post|wsj|the wall street journal)/i),
  s(2, 'USA', 'Bloomberg / CNBC', /^(?:bloomberg(?:\.com)?|cnbc)$/i),
  s(2, 'USA', 'CNN / CBS / NBC / ABC News', /^(?:cnn|cbs news|nbc news|abc news|axios|politico)/i),
  s(2, 'France', 'Le Monde', /^le monde/i),
  s(2, 'France', 'Euronews', /^euronews/i, 'Pan-European broadcaster, privately owned'),
  s(2, 'Hong Kong', 'South China Morning Post', /^south china morning post|^scmp/i, 'Hong Kong newspaper owned by Alibaba'),
  s(2, 'South Korea', 'Yonhap', /^yonhap/i, 'South Korean wire, partly state-funded'),
  s(2, 'Japan', 'Nikkei / The Japan Times', /^(?:nikkei|the japan times)/i),
  s(2, 'Singapore', 'CNA / The Straits Times', /^(?:cna|channel ?news ?asia|the straits times)$/i, 'Singapore outlet with government ties'),
  s(2, 'India', 'The Hindu / Indian Express / Times of India', /^(?:the hindu|the indian express|the times of india|hindustan times|ndtv$)/i),
  s(2, 'Pakistan', 'Dawn', /^dawn/i),
  s(2, 'Ukraine', 'The Kyiv Independent', /^(?:the )?kyiv independent/i, 'Independent Ukrainian outlet'),
  s(2, 'Russia (in exile)', 'Meduza', /^meduza/i, 'Independent Russian outlet in exile'),
  s(2, 'Russia (in exile)', 'The Moscow Times', /^(?:the )?moscow times/i, 'Independent Russian outlet in exile'),
  s(2, 'Israel', 'Haaretz / The Times of Israel / The Jerusalem Post', /^(?:haaretz|the times of israel|the jerusalem post|ynet)/i, 'Israeli outlet'),
  s(2, 'Nigeria', 'Premium Times', /^premium times/i, 'Nigerian investigative outlet'),
  s(2, 'Argentina', 'Buenos Aires Times', /^buenos aires times/i, 'English weekly of Perfil'),
  s(2, 'Uruguay', 'MercoPress', /^mercopress/i, 'South Atlantic news agency'),
  s(2, 'USA', 'RFE/RL', /^(?:rfe\/rl|radio free europe|rferl)/i, 'Funded by the US government'),

  // Tier 3
  s(3, 'UK', 'Middle East Eye', /^middle east eye/i, 'London-based; critics say Qatar-linked'),
  s(3, 'Unknown', 'Clash Report', /^clash report/i, 'Anonymous aggregator, very high volume; reposts quotes and claims'),
  s(3, 'Unknown', 'Insider Paper', /^insider paper/i, 'Aggregator of wire headlines'),
  s(3, 'Unknown', 'War Monitors', /^war monitors?/i, 'Anonymous aggregator, carries gambling ads'),
  s(3, 'Unknown', 'Middle East Spectator', /^middle east spectator/i, 'Anonymous, sympathetic to Iran and its allies'),
  s(3, 'Unknown', 'Military Summary', /^military summary/i, 'Anonymous war analysis, leans to the Russian side'),
  s(3, 'Estonia', 'WarTranslated', /^wartranslated/i, 'Volunteer translations of war posts, pro-Ukrainian'),
  s(3, 'Unknown', 'AMK Mapping', /^amk mapping/i, 'Individual front-line mapper'),
  s(3, 'Unknown', 'Liveuamap', /^liveuamap/i, 'Event map drawn from social media, started in Ukraine'),
  s(3, 'Israel', 'Abu Ali Express', /^abu ali express/i, 'Israeli channel; its owner advised the Israeli army'),
  s(3, 'Palestine', 'Quds News Network', /^quds news/i, 'Palestinian youth network, pro-Palestinian; critics say Hamas-linked'),
  s(3, 'Lebanon', 'The Cradle', /^the cradle/i, 'Sympathetic to Iran, Hezbollah and Syria’s former government'),
  s(3, 'Various', 'Regional and specialist outlets', /^(?:sudan tribune|the irrawaddy|the diplomat|insight crime|balkan insight|crisis group|the defense post|usni news|oc media|jamnews|the new humanitarian|garowe|hiiraan|eye radio|bellingcat|the kathmandu post|morocco world news)/i),
];

const cache = new Map<string, SourceInfo | null>();
/** Listed source for a publisher name, or null. */
export function sourceInfo(name: string): SourceInfo | null {
  const key = name.trim();
  let hit = cache.get(key);
  if (hit === undefined) {
    hit = NEWS_SOURCES.find((x) => x.match.test(key)) ?? null;
    if (cache.size > 5000) cache.clear();
    cache.set(key, hit);
  }
  return hit;
}

/** 1–4 for a listed source; aggregators 4; anything unlisted 3. */
export const sourceTier = (name: string): Tier => sourceInfo(name)?.tier ?? (AGGREGATOR.test(name) ? 4 : 3);
export const isStateMedia = (name: string): boolean => sourceInfo(name)?.state === true;
/** Higher is better; a listed tier-3 source ranks above an unlisted one. */
export function sourceRank(name: string): number {
  const i = sourceInfo(name);
  return i ? 5 - i.tier : AGGREGATOR.test(name) ? 1 : 1.5;
}

// The notes in German, for the same label in the German interface.
const NOTE_DE: Record<string, string> = {
  'Aggregator of wire headlines': 'Sammelt Meldungen von Nachrichtenagenturen',
  'Anonymous aggregator, carries gambling ads': 'Anonymer Sammelkanal mit Glücksspielwerbung',
  'Anonymous aggregator, very high volume; reposts quotes and claims': 'Anonymer Sammelkanal mit sehr vielen Beiträgen; verbreitet Zitate und Behauptungen weiter',
  'Anonymous war analysis, leans to the Russian side': 'Anonyme Kriegsanalysen, eher auf russischer Seite',
  'Anonymous, sympathetic to Iran and its allies': 'Anonym, steht dem Iran und seinen Verbündeten nahe',
  'Australian public broadcaster': 'Australischer öffentlich-rechtlicher Sender',
  'Canadian public broadcaster': 'Kanadischer öffentlich-rechtlicher Sender',
  'Chinese state media': 'Chinesisches Staatsmedium',
  'English weekly of Perfil': 'Englische Wochenzeitung von Perfil',
  'Event map drawn from social media, started in Ukraine': 'Ereigniskarte aus sozialen Medien, in der Ukraine gegründet',
  'French public broadcaster': 'Französischer öffentlich-rechtlicher Sender',
  'Funded by the US government': 'Von der US-Regierung finanziert',
  'Funded by the state of Qatar': 'Vom Staat Katar finanziert',
  'German public broadcaster': 'Deutscher öffentlich-rechtlicher Sender',
  'Government news agency': 'Staatliche Nachrichtenagentur',
  'Hong Kong newspaper owned by Alibaba': 'Hongkonger Zeitung im Besitz von Alibaba',
  'Independent Russian outlet in exile': 'Unabhängiges russisches Exilmedium',
  'Independent Ukrainian outlet': 'Unabhängiges ukrainisches Medium',
  'Individual front-line mapper': 'Einzelperson, die Frontkarten erstellt',
  'Iranian state media': 'Iranisches Staatsmedium',
  'Iranian state or semi-official media': 'Staatliches oder halbamtliches iranisches Medium',
  'Israeli army channel': 'Kanal der israelischen Armee',
  'Israeli channel; its owner advised the Israeli army': 'Israelischer Kanal; der Betreiber beriet die israelische Armee',
  'Israeli outlet': 'Israelisches Medium',
  'Japanese public broadcaster / wire': 'Japanischer öffentlich-rechtlicher Sender / Agentur',
  'London-based; critics say Qatar-linked': 'Sitz in London; laut Kritikern mit Verbindungen zu Katar',
  'Nigerian investigative outlet': 'Nigerianisches Investigativmedium',
  'Official press office': 'Amtliche Pressestelle',
  'Palestinian youth network, pro-Palestinian; critics say Hamas-linked': 'Palästinensisches Jugendnetzwerk, propalästinensisch; laut Kritikern mit Verbindungen zur Hamas',
  'Pan-European broadcaster, privately owned': 'Paneuropäischer Sender in Privatbesitz',
  'Repost, social or reference site': 'Weiterverbreitung, soziales Netzwerk oder Nachschlagewerk',
  'Reposts African outlets and press releases': 'Verbreitet Beiträge afrikanischer Medien und Pressemitteilungen',
  'Russian state media': 'Russisches Staatsmedium',
  'Russian state news agency': 'Russische staatliche Nachrichtenagentur',
  'Singapore outlet with government ties': 'Medium aus Singapur mit Nähe zur Regierung',
  'South Atlantic news agency': 'Nachrichtenagentur für den Südatlantik',
  'South Korean wire, partly state-funded': 'Südkoreanische Agentur, teils staatlich finanziert',
  'Sympathetic to Iran, Hezbollah and Syria’s former government': 'Steht dem Iran, der Hisbollah und der früheren syrischen Regierung nahe',
  'Turkish state media': 'Türkisches Staatsmedium',
  'UK newspaper, centre-left': 'Britische Zeitung, Mitte-links',
  'UK public broadcaster': 'Britischer öffentlich-rechtlicher Sender',
  'US public broadcaster': 'US-amerikanischer öffentlicher Sender',
  'Ukrainian government platform': 'Plattform der ukrainischen Regierung',
  'United Nations': 'Vereinte Nationen',
  'Volunteer translations of war posts, pro-Ukrainian': 'Ehrenamtliche Übersetzungen von Kriegsbeiträgen, proukrainisch',
};
export const noteDe = (note?: string): string | undefined => (note ? NOTE_DE[note] : undefined);
