// Cyber picture:
//  - CISA Known Exploited Vulnerabilities (KEV): flaws confirmed exploited in the wild.
//  - ransomware.live: victims posted on ransomware gangs' leak sites, by country.
//    The public file allows one download per 30 min per IP, so refresh hourly.
//  - Cyber news per country (Google News).
import { BY_ISO3, COUNTRY_LIST } from '../world/countryIndex';
import { fetchNewsStrict } from '../providers/googleNews';
import { whileActive } from '../activity';
import { parseUtc } from '../lib/time';

export interface KevItem {
  cve: string;
  vendor: string;
  product: string;
  name: string;
  added: string;
  due: string;
  ransomware: boolean;
  description: string;
}

export interface Victim {
  name: string;
  group: string;
  sector: string;
  iso3: string | null;
  discoveredMs: number;
  website: string;
}

let kev: KevItem[] = [];
let kevAt: number | null = null;
let victims: Victim[] = [];
let victimsAt: number | null = null;

const ISO2 = new Map(COUNTRY_LIST.map((c) => [c.iso2.toUpperCase(), c.iso3]));
const NAME = new Map(COUNTRY_LIST.map((c) => [c.name.toLowerCase(), c.iso3]));
const toIso3 = (v: unknown): string | null => {
  const s = String(v ?? '').trim();
  if (!s) return null;
  if (s.length === 2) return ISO2.get(s.toUpperCase()) ?? null;
  if (s.length === 3 && BY_ISO3[s.toUpperCase()]) return s.toUpperCase();
  return NAME.get(s.toLowerCase()) ?? null;
};

async function getJson(url: string, timeoutMs = 60000): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal, headers: { 'User-Agent': 'Mozilla/5.0 (worldmonitor)' } });
    if (!res.ok) throw new Error(`http ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function refreshKev(): Promise<void> {
  try {
    const j = (await getJson('https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json')) as {
      vulnerabilities: Record<string, string>[];
    };
    kev = j.vulnerabilities
      .map((v) => ({
        cve: v.cveID,
        vendor: v.vendorProject,
        product: v.product,
        name: v.vulnerabilityName,
        added: v.dateAdded,
        due: v.dueDate,
        ransomware: /^known$/i.test((v.knownRansomwareCampaignUse ?? '').trim()),
        description: (v.shortDescription ?? '').slice(0, 400),
      }))
      .sort((a, b) => b.added.localeCompare(a.added))
      .slice(0, 60);
    kevAt = Date.now();
  } catch (err) {
    console.warn('[cyber] KEV refresh failed', (err as Error).message);
  }
}

async function refreshVictims(): Promise<void> {
  try {
    const j = await getJson('https://data.ransomware.live/victims.json', 90000);
    const list = Array.isArray(j) ? (j as Record<string, unknown>[]) : [];
    if (!list.length) throw new Error('empty or rate-limited');
    const cutoff = Date.now() - 30 * 86400 * 1000;
    victims = list
      .map((v) => ({
        name: String(v.post_title ?? v.victim ?? '').trim(),
        group: String(v.group_name ?? v.group ?? ''),
        sector: String(v.activity ?? ''),
        iso3: toIso3(v.country),
        discoveredMs: parseUtc(String(v.discovered ?? v.published ?? v.attackdate ?? '')),
        website: String(v.website ?? ''),
      }))
      .filter((v) => v.name && Number.isFinite(v.discoveredMs) && v.discoveredMs >= cutoff)
      .sort((a, b) => b.discoveredMs - a.discoveredMs);
    victimsAt = Date.now();
  } catch (err) {
    console.warn('[cyber] ransomware victims refresh failed', (err as Error).message);
  }
}

export function startCyber(): void {
  refreshKev();
  setTimeout(refreshVictims, 30 * 1000);
  whileActive(refreshKev, 6 * 3600 * 1000);
  whileActive(refreshVictims, 65 * 60 * 1000);
}

/** Ransomware victims (last 30 days) per country, for the globe layer. */
export function cyberByCountry(): Record<string, { count: number; last7: number }> {
  const out: Record<string, { count: number; last7: number }> = {};
  const week = Date.now() - 7 * 86400 * 1000;
  for (const v of victims) {
    if (!v.iso3) continue;
    const o = (out[v.iso3] ??= { count: 0, last7: 0 });
    o.count++;
    if (v.discoveredMs >= week) o.last7++;
  }
  return out;
}

export function cyberOverview() {
  const groups = new Map<string, number>();
  for (const v of victims) groups.set(v.group, (groups.get(v.group) ?? 0) + 1);
  return {
    kev: kev.slice(0, 25),
    kevAt,
    victims: victims.slice(0, 40),
    victimsTotal: victims.length,
    topGroups: [...groups.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([name, count]) => ({ name, count })),
    victimsAt,
  };
}

// A failed search (429…) keeps the previous items and is retried after 2 min,
// instead of caching an empty list as success for 30 min.
const newsCache = new Map<string, { at: number; items: unknown[]; failed?: boolean }>();

export async function cyberCountry(iso3: string) {
  const meta = BY_ISO3[iso3];
  const list = victims.filter((v) => v.iso3 === iso3);
  let news = newsCache.get(iso3);
  if (!news || Date.now() - news.at > (news.failed ? 2 : 30) * 60 * 1000) {
    try {
      const raw = await fetchNewsStrict(`"${meta?.name ?? iso3}" (cyberattack OR ransomware OR hackers OR "data breach")`, 14);
      news = { at: Date.now(), items: raw.slice(0, 15).map((a) => ({ title: a.title, source: a.source, url: a.url, publishedMs: a.publishedMs })) };
    } catch {
      news = { at: Date.now(), items: news?.items ?? [], failed: true };
    }
    newsCache.set(iso3, news);
  }
  return { victims: list.slice(0, 50), victimsTotal: list.length, news: news.items, victimsAt };
}
