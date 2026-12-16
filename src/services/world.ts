// Client for the neutral world-monitor API (/api/world, /api/country/:iso3).

export type ThreatLevel = 'Stable' | 'Guarded' | 'Elevated' | 'High' | 'Severe';
export type ThreatCategory = 'conflict' | 'terror' | 'unrest' | 'crisis' | 'escalation';

export interface IndexEntry {
  iso3: string;
  name: string;
  nameDe: string;
  flag: string;
  region: string;
  subregion: string;
}

export interface TensionDriver {
  iso3: string;
  name: string;
  score: number;
  weight: number;
}

export interface WorldTension {
  score: number;
  level: 1 | 2 | 3 | 4 | 5;
  label: string;
  components: { key: string; label: string; value: number; detail: string; drivers: TensionDriver[] }[];
  hotspots: number;
  coverage: { swept: number; total: number };
  updatedAt: number | null;
}

export interface WorldResponse {
  index: IndexEntry[];
  /** ISO numeric id (or atlas name) → ISO3 */
  atlas: Record<string, string>;
  threat: Record<string, { score: number; level: ThreatLevel }>;
  tension: WorldTension;
}

export interface Headline {
  title: string;
  source: string;
  url: string;
  publishedMs: number;
  categories: ThreatCategory[];
}

export interface Threat {
  score: number;
  level: ThreatLevel;
  split: Record<ThreatCategory, number>;
  flagged: number;
  total: number;
  /** 'v1' = scored by method threat-v1.0 with a breakdown; 'provisional' = keyword share before the first run. */
  method?: 'v1' | 'provisional';
  breakdown?: ThreatBreakdown;
}

export type LiveChannel = 'conflict' | 'recent' | 'hazard' | 'unrest' | 'news' | 'deesc' | 'floor';

/** A server message rendered client-side with i18n key `sc.m.<k>`. */
export interface ScoreMsg {
  k: string;
  v?: Record<string, string | number>;
}

export interface ScoreEvidence {
  title: string;
  url: string | null;
  source: string;
  ts: number;
  severity: number;
  rule: string;
}

/** How a country's score is made up; the points add up to the score. */
export interface ThreatBreakdown {
  methodVersion: string;
  asOf: number;
  baseline: {
    value: number;
    points: number;
    source: string;
    estimated: boolean;
    /** Long-term stability, World Bank WGI (0–100, higher = less stable). */
    stability: { value: number; pv: number; year: string } | null;
    /** Past conflict, UCDP organized-violence deaths (0–100). */
    conflict: { value: number; deathsPerYear: number; coverage: string } | null;
    /** UCDP deaths in the latest 90-day window (threat-v2). */
    recent?: { located: number; abroad: number; stateBased: number; from: string; to: string; perMonth: number } | null;
    /** Translatable version of `source` (threat-v2.1+). */
    lines?: ScoreMsg[];
  };
  channels: {
    key: LiveChannel;
    value: number | null;
    points: number;
    reading: 'escalation' | 'sustained' | 'official alert' | 'quiet' | 'unknown' | 'ucdp war' | 'ucdp active' | 'capped';
    detail: string;
    /** Translatable version of `detail` (threat-v2.1+). */
    lines?: ScoreMsg[];
    evidence: ScoreEvidence[];
  }[];
  confidence: { value: number; label: 'High' | 'Medium' | 'Low'; notes: string[]; noteMsgs?: ScoreMsg[] };
  historyDays: number;
  stories7d: number;
}

export interface Leader {
  name: string;
  office: string;
  /** `…De`: Wikidata's German label; absent when it has none (the English one is shown). */
  officeDe?: string;
  photo: string | null;
  wikidata: string;
  /** Acting / interim holder of the office. */
  acting?: boolean;
  /** Head of state or of government. */
  role?: 'hos' | 'hog';
}

export interface Chamber {
  name: string;
  nameDe?: string;
  seats: number | null;
  parties: { name: string; nameDe?: string; seats: number; color: string }[];
  wikidata: string;
  nonpartisan?: boolean;
}

export interface CountryProfile {
  meta: {
    iso3: string;
    iso2: string;
    name: string;
    nameDe: string;
    official: string;
    flag: string;
    capital: string;
    region: string;
    subregion: string;
    area: number;
    languages: string[];
    languagesDe?: string[];
    currencies: { code: string; name: string; symbol: string }[];
    borders: string[];
    unMember: boolean;
    landlocked: boolean;
  };
  government: {
    system: string[];
    systemDe?: string[];
    headOfState: Leader | null;
    headOfGovernment: Leader | null;
    capital: { name: string; nameDe?: string; lat: number; lon: number } | null;
    legislature: { name: string; nameDe?: string; chambers: Chamber[] } | null;
    wikidata: string;
  } | null;
  indicators:
    | (Partial<
    Record<
      'population' | 'gdp' | 'gdpGrowth' | 'gdpPerCapita' | 'inflation' | 'unemployment' | 'debt' | 'military',
      { value: number; year: string; /** Source when not the World Bank (Eurostat, Wikidata). */ src?: string }
    >
  > & { failed?: string[] }) | null;
  /** The exchange-rate service didn't answer. */
  fxFailed?: boolean;
  weather: {
    tempC: number;
    code: number;
    windKmh: number;
    windDir: number;
    humidity: number;
    precipMm: number;
    cloud: number;
    timezone: string;
    utcOffsetSec: number;
    daily: { date: string; code: number; max: number; min: number }[];
  } | null;
  weatherAt: string;
  weatherAtDe?: string;
  fx: { code: string; name: string; symbol: string; perUsd: number; usd: number; updatedAt: number } | null;
  threat: Threat | null;
  headlines: Headline[];
  pulseAt: number | null;
}

export async function getWorld(): Promise<WorldResponse> {
  const res = await fetch('/api/world');
  if (!res.ok) throw new Error(`world ${res.status}`);
  return res.json();
}

export async function getCountry(iso3: string): Promise<CountryProfile> {
  const res = await fetch(`/api/country/${encodeURIComponent(iso3)}`, { signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`country ${res.status}`);
  return res.json();
}

export async function getCountryGov(
  iso3: string,
): Promise<Pick<CountryProfile, 'government' | 'weather' | 'weatherAt' | 'weatherAtDe'>> {
  const res = await fetch(`/api/country/${encodeURIComponent(iso3)}/gov`, { signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`country gov ${res.status}`);
  return res.json();
}

export async function getHotspots(): Promise<{ items: (Headline & { iso3: string })[] }> {
  const res = await fetch('/api/world/hotspots');
  if (!res.ok) throw new Error(`hotspots ${res.status}`);
  return res.json();
}

// ---- shared presentation helpers ----------------------------------------
export const THREAT_COLORS: Record<ThreatLevel, string> = {
  Stable: '#5f9a78',
  Guarded: '#9fae62',
  Elevated: '#d2b155',
  High: '#d68a4e',
  Severe: '#c4544a',
};

export const TENSION_COLORS = ['#5f9a78', '#9fae62', '#d2b155', '#d68a4e', '#c4544a'];

export const CATEGORY_LABELS: Record<ThreatCategory, string> = {
  conflict: 'Armed conflict',
  terror: 'Terrorism',
  unrest: 'Civil unrest',
  crisis: 'Humanitarian',
  escalation: 'Escalation',
};

export function ago(ms: number): string {
  const m = Math.max(0, Math.round((Date.now() - ms) / 60000));
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.round(h / 24)}d ago`;
}

// ---- Phase 2: feed, briefs, chat ---------------------------------------------
export interface FeedItem {
  id: string;
  kind: 'telegram' | 'news';
  source: string;
  sourceNote?: string;
  /** German version of sourceNote, when the server has one. */
  sourceNoteDe?: string;
  /** Source tier, 1 (wires) to 4 (state media, aggregators). */
  tier?: 1 | 2 | 3 | 4;
  state?: boolean;
  /** Countries only mentioned, not where it happens. */
  mentioned?: string[];
  url: string;
  title: string;
  text?: string;
  publishedMs: number;
  countries: string[];
  categories: ThreatCategory[];
}

export interface FeedParams {
  iso3?: string | null;
  kind?: 'all' | 'telegram' | 'news';
  cat?: ThreatCategory | 'flagged' | null;
  q?: string;
  limit?: number;
}

export async function getFeed(p: FeedParams = {}): Promise<FeedItem[]> {
  const qs = new URLSearchParams();
  if (p.iso3) qs.set('iso3', p.iso3);
  if (p.kind && p.kind !== 'all') qs.set('kind', p.kind);
  if (p.cat) qs.set('cat', p.cat);
  if (p.q) qs.set('q', p.q);
  qs.set('limit', String(p.limit ?? 200));
  const res = await fetch(`/api/feed?${qs}`, { signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`feed ${res.status}`);
  return (await res.json()).items;
}

export interface WorldBrief {
  headline: string;
  summary: string;
  sections: { title: string; body: string }[];
  watch: { iso3: string; country: string; reason: string }[];
  generatedAt: number;
  lang: 'en' | 'de';
  /** World tension when the brief was written. */
  tension?: { score: number; label: string };
}

export interface CountryBrief {
  headline: string;
  situation: string;
  developments: string[];
  outlook: string;
  watch: string[];
  /** 'short' for quiet countries: headline and two sentences only. */
  depth?: 'full' | 'short';
  generatedAt: number;
  lang: 'en' | 'de';
}

export async function getWorldBrief(
  lang: string,
  retry = false,
): Promise<{ brief: WorldBrief | null; generating: boolean; ai: boolean; reason?: 'warming' | 'failed' }> {
  const res = await fetch(`/api/brief/world?lang=${lang}${retry ? '&retry=1' : ''}`);
  if (!res.ok) throw new Error(`brief ${res.status}`);
  return res.json();
}

export async function getCountryBrief(iso3: string, lang: string): Promise<{ brief: CountryBrief | null; ai: boolean }> {
  const res = await fetch(`/api/brief/country/${encodeURIComponent(iso3)}?lang=${lang}`, { signal: AbortSignal.timeout(65000) });
  if (!res.ok) throw new Error(`brief ${res.status}`);
  return res.json();
}

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

/** Why the chat gave no answer; worded by i18n keys `chat.err.<code>`. */
export type ChatErrorCode = 'ai-off' | 'rate-minute' | 'rate-day' | 'ai-failed' | 'bad-request' | 'timeout' | 'network';
export class ChatError extends Error {
  code: ChatErrorCode;
  constructor(code: ChatErrorCode) {
    super(code);
    this.code = code;
  }
}
const CHAT_CODES: readonly string[] = ['ai-off', 'rate-minute', 'rate-day', 'ai-failed', 'bad-request'];

export async function askChat(messages: ChatTurn[], iso3: string | null, lang: string): Promise<string> {
  let res: Response;
  try {
    res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: messages.slice(-12), iso3, lang }),
      signal: AbortSignal.timeout(65000), // the server gives up after about 50 s
    });
  } catch (e) {
    throw new ChatError((e as Error).name === 'TimeoutError' ? 'timeout' : 'network');
  }
  const j = (await res.json().catch(() => ({}))) as { reply?: string; error?: string };
  // A proxy's 502/504 page carries no code of ours.
  if (!res.ok || !j.reply) throw new ChatError(CHAT_CODES.includes(j.error ?? '') ? (j.error as ChatErrorCode) : 'ai-failed');
  return j.reply;
}
