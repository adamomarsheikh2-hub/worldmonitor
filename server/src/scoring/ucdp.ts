// Past conflict (threat score baseline): Uppsala Conflict Data Program
// (UCDP), verified organized-violence deaths per country — state-based
// conflict, non-state conflict and one-sided violence against civilians.
// Licence CC BY 4.0; cite UCDP. No key (bulk downloads; the API needs a token).
//
//   2024, 2025: Organized Violence country-year dataset (final figures)
//   2026 so far: UCDP Candidate GED monthly event files (preliminary)
//
// Weighted yearly deaths D = 0.6 × 2026 (annualised) + 0.3 × 2025 + 0.1 × 2024,
// scored 0–100 on a log scale: 0 → 0, ~6 → 10, 25 (UCDP's conflict threshold)
// → 24, ~1,000 → 70, ≥10,000 → 100.
//
// UCDP codes Gaza and the West Bank under Israel. Candidate events carry
// coordinates, so 2026 deaths there go to Palestine; for 2024–2025 Israel's
// country-year total is split by the 2026 Gaza/West Bank share (approximation).
//
// Recent armed violence (threat-v2 structural part): deaths in the latest 90
// days of candidate events, both where they happened and — for a government
// that is side A or B of an event in another country — abroad (belligerent
// credit). State-based (type 1) deaths are kept apart for the war floor.
//
// Refreshed weekly; the computed table is cached in the KV store.
import { inflateRawSync } from 'node:zlib';
import countries from 'world-countries';
import { BY_ISO3 } from '../world/countryIndex';
import { kvGet, kvSet } from '../world/persist';

const PAGE = 'https://ucdp.uu.se/downloads/';
// v4 adds stateAbroad; until it is built the v3 table stands in (abroad then counts in full).
const KEY = 'baseline:ucdp:v4';
const PREV_KEY = 'baseline:ucdp:v3';
const RECENT_DAYS = 90;
const TTL = 7 * 86400000;
const FULL_DEATHS = 10000;
const SOFT = 5; // keeps a single small incident from reading as conflict history

export interface RecentViolence {
  /** Deaths located in the country, latest 90 days of candidate events. */
  located: number;
  /** Deaths in other countries' events where this government was side A or B. */
  abroad: number;
  /** State-based (type 1) deaths, located + abroad. */
  stateBased: number;
  /** The abroad part of stateBased (the war floor credits it at a reduced weight, like the structural part). */
  stateAbroad?: number;
  /** Window covered, inclusive (YYYY-MM-DD). */
  from: string;
  to: string;
}

export interface ConflictHistory {
  value: number; // 0–100
  deathsPerYear: number; // weighted D
  byYear: Record<string, number>;
  /** Latest 90 days, or null when this year's candidate data doesn't span them yet. */
  recent?: RecentViolence | null;
}

interface Table {
  builtAt: number;
  coverage: string; // e.g. "2024–2025 final, 2026 Jan–Oct preliminary"
  countries: Record<string, ConflictHistory>;
}

let table: Table | null = null;

export function historyFor(iso3: string): ConflictHistory | null {
  if (!table) return null;
  return table.countries[iso3] ?? { value: 0, deathsPerYear: 0, byYear: {} };
}
export function ucdpStatus() {
  return table ? { countries: Object.keys(table.countries).length, coverage: table.coverage, builtAt: table.builtAt } : null;
}
export function ucdpCoverage(): string | null {
  return table?.coverage ?? null;
}

// ---- names → ISO3 -------------------------------------------------------------
const ALIASES: Record<string, string> = {
  'bosnia-herzegovina': 'BIH', 'ivory coast': 'CIV', 'dr congo': 'COD', congo: 'COG', 'kingdom of eswatini': 'SWZ',
  'united states of america': 'USA', russia: 'RUS', vietnam: 'VNM', yemen: 'YEM', serbia: 'SRB', 'north macedonia': 'MKD',
  'macedonia, fyr': 'MKD', iran: 'IRN', syria: 'SYR', laos: 'LAO', 'south korea': 'KOR', 'north korea': 'PRK',
  'east timor': 'TLS', 'cape verde': 'CPV', gambia: 'GMB', 'czech republic': 'CZE', 'myanmar': 'MMR',
  cambodia: 'KHM', madagascar: 'MDG', zimbabwe: 'ZWE', samoa: 'WSM', 'guinea-bissau': 'GNB', tanzania: 'TZA',
  bolivia: 'BOL', venezuela: 'VEN', moldova: 'MDA', 'united kingdom': 'GBR', taiwan: 'TWN',
  'south sudan': 'SSD', palestine: 'PSE', turkey: 'TUR', 'turkiye': 'TUR', 'antigua & barbuda': 'ATG',
};
const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s*\(.*?\)\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
const NAME_TO_ISO = (() => {
  const m = new Map<string, string>();
  for (const c of countries) {
    for (const n of [c.name.common, c.name.official, ...(c.altSpellings ?? [])]) if (n) m.set(norm(n), c.cca3);
  }
  for (const [k, v] of Object.entries(ALIASES)) m.set(k, v);
  return m;
})();
function isoOf(name: string): string | null {
  const iso = NAME_TO_ISO.get(norm(name));
  return iso && BY_ISO3[iso] ? iso : null;
}
/** Country name (as UCDP or ACLED write it) → ISO3 of a tracked country. */
export const isoOfName = isoOf;

// ---- tiny CSV + zip readers -------------------------------------------------------
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cur += '"';
          i++;
        } else q = false;
      } else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') {
      row.push(cur);
      cur = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cur);
      cur = '';
      if (row.length > 1) rows.push(row);
      row = [];
    } else cur += ch;
  }
  if (cur || row.length) {
    row.push(cur);
    rows.push(row);
  }
  return rows;
}

/** First .csv file in a zip archive (stored or deflated). */
function unzipFirstCsv(buf: Buffer): string | null {
  let off = 0;
  while (off + 30 <= buf.length && buf.readUInt32LE(off) === 0x04034b50) {
    const method = buf.readUInt16LE(off + 8);
    const flags = buf.readUInt16LE(off + 6);
    let size = buf.readUInt32LE(off + 18);
    const nameLen = buf.readUInt16LE(off + 26);
    const extraLen = buf.readUInt16LE(off + 28);
    const name = buf.toString('utf8', off + 30, off + 30 + nameLen);
    const start = off + 30 + nameLen + extraLen;
    if (flags & 0x08 || size === 0) {
      // Size in the data descriptor / central directory: read it from there.
      const cd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
      if (cd > 0) size = buf.readUInt32LE(cd + 20);
    }
    const data = buf.subarray(start, start + size);
    if (name.toLowerCase().endsWith('.csv')) {
      return (method === 8 ? inflateRawSync(data) : data).toString('utf8');
    }
    off = start + size;
  }
  return null;
}

async function get(url: string, timeoutMs = 120000): Promise<Buffer | null> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { 'User-Agent': 'Mozilla/5.0 (worldmonitor)' } });
    if (!res.ok) return null;
    return Buffer.from(await res.arrayBuffer());
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

// ---- build ----------------------------------------------------------------------
async function build(): Promise<Table | null> {
  const page = (await get(PAGE, 30000))?.toString('utf8');
  if (!page) return null;
  const links = [...page.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
  const cyUrl = links.find((l) => /organizedviolencecy\/organizedviolencecy-\d+-csv\.zip$/.test(l));
  // Candidate GED for the current year: monthly files and year-to-date bundles.
  const year = new Date().getUTCFullYear();
  const yy = String(year).slice(2);
  const candUrls = links.filter((l) => new RegExp(`candidateged/GEDEvent_v${yy}_[0-9_]+\\.csv$`, 'i').test(l));
  if (!cyUrl) return null;

  // Country-year: final totals for the two previous years.
  const cyZip = await get(cyUrl);
  const cyCsv = cyZip ? unzipFirstCsv(cyZip) : null;
  if (!cyCsv) return null;
  const cy = parseCsv(cyCsv);
  const h = cy[0];
  const col = (n: string) => h.indexOf(n);
  const [iC, iY, iSb, iNs, iOs] = ['country', 'year', 'sb_total_deaths_best', 'ns_total_deaths_best', 'os_total_deaths_best'].map(col);
  const yearly = new Map<string, Record<string, number>>(); // iso3 → year → deaths
  const add = (iso: string, y: string, d: number) => {
    const m = yearly.get(iso) ?? yearly.set(iso, {}).get(iso)!;
    m[y] = (m[y] ?? 0) + d;
  };
  const unmatched = new Set<string>();
  for (const r of cy.slice(1)) {
    const y = Number(r[iY]);
    if (y !== year - 1 && y !== year - 2) continue;
    const iso = isoOf(r[iC]);
    if (!iso) {
      unmatched.add(r[iC]);
      continue;
    }
    add(iso, String(y), (Number(r[iSb]) || 0) + (Number(r[iNs]) || 0) + (Number(r[iOs]) || 0));
  }

  // Candidate events this year, de-duplicated by event id across files.
  const seen = new Set<string>();
  let lastDate = '';
  let firstDate = '';
  let gazaShare = { pse: 0, isr: 0 };
  // Every event's date, place, deaths, type and the governments involved, for the recent window.
  const evs: { date: string; iso: string; deaths: number; state: boolean; govs: string[] }[] = [];
  for (const url of candUrls) {
    const buf = await get(url);
    if (!buf) continue;
    const rows = parseCsv(buf.toString('utf8'));
    const hh = rows[0];
    const c = (n: string) => hh.indexOf(n);
    const [jId, jC, jBest, jAdm, jDate, jType, jSa, jSb] = ['id', 'country', 'best', 'adm_1', 'date_start', 'type_of_violence', 'side_a', 'side_b'].map(c);
    for (const r of rows.slice(1)) {
      const id = r[jId];
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const date = (r[jDate] ?? '').slice(0, 10);
      if (!date.startsWith(String(year))) continue;
      if (date > lastDate) lastDate = date;
      if (!firstDate || date < firstDate) firstDate = date;
      let iso = isoOf(r[jC] ?? '');
      const deaths = Number(r[jBest]) || 0;
      if (iso === 'ISR' && /gaza|west bank/i.test(r[jAdm] ?? '')) {
        iso = 'PSE';
        gazaShare.pse += deaths;
      } else if (iso === 'ISR') gazaShare.isr += deaths;
      if (!iso) {
        unmatched.add(r[jC]);
        continue;
      }
      add(iso, String(year), deaths);
      const govs = [`${r[jSa] ?? ''}`, `${r[jSb] ?? ''}`]
        .flatMap((s) => [...s.matchAll(/Government of (.+?)(?=,\s*Government of|\s+and\s+Government of|,|$)/g)].map((m) => isoOf(m[1].trim())))
        .filter((g): g is string => !!g && g !== iso);
      evs.push({ date, iso, deaths, state: r[jType] === '1', govs: [...new Set(govs)] });
    }
  }
  if (!lastDate) return null;

  // Split Israel's earlier country-year totals by this year's Gaza/West Bank share.
  const isr = yearly.get('ISR');
  const share = gazaShare.pse + gazaShare.isr > 0 ? gazaShare.pse / (gazaShare.pse + gazaShare.isr) : 0;
  if (isr && share > 0) {
    for (const y of [String(year - 1), String(year - 2)]) {
      const d = isr[y] ?? 0;
      add('PSE', y, d * share);
      isr[y] = d * (1 - share);
    }
  }

  // Recent window: the latest 90 days of candidate events (needs data that far back).
  const winFrom = new Date(Date.parse(`${lastDate}T00:00:00Z`) - (RECENT_DAYS - 1) * 86400000).toISOString().slice(0, 10);
  const recentBy = new Map<string, RecentViolence>();
  if (firstDate && firstDate <= winFrom) {
    const rv = (iso: string) =>
      recentBy.get(iso) ?? recentBy.set(iso, { located: 0, abroad: 0, stateBased: 0, stateAbroad: 0, from: winFrom, to: lastDate }).get(iso)!;
    for (const e of evs) {
      if (e.date < winFrom) continue;
      const here = rv(e.iso);
      here.located += e.deaths;
      if (e.state) here.stateBased += e.deaths;
      // A side with several governments shares the credit between them.
      for (const g of e.govs) {
        const there = rv(g);
        there.abroad += e.deaths / e.govs.length;
        if (e.state) {
          there.stateBased += e.deaths / e.govs.length;
          there.stateAbroad = (there.stateAbroad ?? 0) + e.deaths / e.govs.length;
        }
      }
    }
  }

  const monthsCovered = Math.max(1, new Date(`${lastDate}T00:00:00Z`).getUTCMonth() + 1);
  const out: Record<string, ConflictHistory> = {};
  for (const [iso, by] of yearly) {
    const d =
      0.6 * ((by[String(year)] ?? 0) * 12) / monthsCovered + 0.3 * (by[String(year - 1)] ?? 0) + 0.1 * (by[String(year - 2)] ?? 0);
    const value = Math.min(100, (100 * Math.log10(1 + d / SOFT)) / Math.log10(1 + FULL_DEATHS / SOFT));
    out[iso] = {
      value: Math.round(value * 10) / 10,
      deathsPerYear: Math.round(d),
      byYear: Object.fromEntries(Object.entries(by).map(([y, v]) => [y, Math.round(v)])),
      recent: recentBy.size ? recentOf(recentBy.get(iso), winFrom, lastDate) : null,
    };
  }
  // Countries whose only recent role is fighting abroad.
  for (const [iso, r] of recentBy) {
    if (out[iso]) continue;
    out[iso] = { value: 0, deathsPerYear: 0, byYear: {}, recent: recentOf(r, winFrom, lastDate) };
  }
  if (unmatched.size) console.warn(`[ucdp] unmatched country names: ${[...unmatched].slice(0, 12).join(', ')}`);
  const month = new Date(`${lastDate}T00:00:00Z`).toLocaleString('en', { month: 'short', timeZone: 'UTC' });
  return {
    builtAt: Date.now(),
    coverage: `${year - 2}–${year - 1} final, ${year} Jan–${month} preliminary`,
    countries: out,
  };
}

function recentOf(r: RecentViolence | undefined, from: string, to: string): RecentViolence {
  const x = r ?? { located: 0, abroad: 0, stateBased: 0, stateAbroad: 0, from, to };
  return {
    ...x,
    located: Math.round(x.located),
    abroad: Math.round(x.abroad),
    stateBased: Math.round(x.stateBased),
    stateAbroad: Math.round(x.stateAbroad ?? 0),
  };
}

/** Loads the cached table at once; rebuilds in the background when older than a week. */
export async function loadConflictHistory(): Promise<void> {
  const cached = await kvGet<Table>(KEY);
  if (cached?.value) table = cached.value;
  if (cached && Date.now() - cached.updatedAt < TTL) return;
  // First boot on a new table version: serve the previous one while rebuilding.
  const prev = cached ? null : await kvGet<Table>(PREV_KEY);
  if (prev?.value) table = prev.value;
  void rebuild(!!cached || !!prev?.value);
}

let building = false;
async function rebuild(hadCache: boolean): Promise<void> {
  if (building) return;
  building = true;
  const fresh = await build().catch((err) => {
    console.error('[ucdp] build failed', (err as Error).message);
    return null;
  });
  if (fresh) {
    table = fresh;
    await kvSet(KEY, fresh);
    console.log(`[ucdp] conflict history for ${Object.keys(fresh.countries).length} countries (${fresh.coverage})`);
  } else if (!hadCache) {
    console.error('[ucdp] unavailable; baseline uses World Bank stability only');
  }
  building = false;
}
