// GDELT 2.0 event files (keyless, no rate limit): every 15 minutes GDELT publishes
// the events it coded from world news in that window, as a small zipped
// tab-separated file listed in http://data.gdeltproject.org/gdeltv2/lastupdate.txt.
// This replaces the DOC API "tonechart" query (providers/gdelt.ts), which answered
// "HTTP 429" even at one request every 15-27 s, from Railway and from a desktop.
//
// Per country (where the event happened, ActionGeo_CountryCode, FIPS codes) over
// the last 24 hours: the article-weighted average tone, and the share of articles
// about conflict events (CAMEO QuadClass 3 verbal conflict, 4 material conflict).
// The 0-100 instability reading keeps the old formula's scale (50 - 6 x tone) and
// adds the conflict share. Docs: docs/providers/gdelt.md.
import { inflateRawSync } from 'node:zlib';
import type { GdeltSignal } from './gdelt';

const INDEX = 'http://data.gdeltproject.org/gdeltv2/lastupdate.txt';
const BASE = 'http://data.gdeltproject.org/gdeltv2/';
const EVERY_MS = 15 * 60 * 1000;
const WINDOW = 96; // 15-minute files = 24 hours
const MIN_EVENTS = 15; // fewer events in a day: no reading (WFVI uses its baseline)
const COL = { quad: 29, articles: 33, tone: 34, country: 53 } as const;

// ISO3 → FIPS 10-4 (GDELT's country codes) for the countries read.
const FIPS: Record<string, string> = {
  ARE: 'AE', GBR: 'UK', CHN: 'CH', IND: 'IN', FRA: 'FR', DEU: 'GM', USA: 'US', CHE: 'SZ', SGP: 'SN', ITA: 'IT',
  SAU: 'SA', LUX: 'LU', IRL: 'EI', NLD: 'NL', HKG: 'HK',
};

interface Agg {
  events: number;
  articles: number;
  toneSum: number; // tone x articles
  conflict: number; // articles of QuadClass 3-4
}
/** One file's aggregates per FIPS code, newest last. */
const files: { stamp: string; by: Map<string, Agg> }[] = [];
const status = { ok: false, lastOk: null as number | null, files: 0, error: null as string | null };

export function gdeltEventsStatus() {
  return { ...status, files: files.length };
}

/** The last 24 hours for one country, or null with too few events. */
export function gdeltSignal(iso3: string): GdeltSignal | null {
  const code = FIPS[iso3];
  if (!code) return null;
  const a: Agg = { events: 0, articles: 0, toneSum: 0, conflict: 0 };
  // Only files from the last 24 hours: if GDELT stops publishing, readings age out.
  const since = stampOf(Date.now() - WINDOW * EVERY_MS);
  for (const f of files) {
    if (f.stamp < since) continue;
    const x = f.by.get(code);
    if (!x) continue;
    a.events += x.events;
    a.articles += x.articles;
    a.toneSum += x.toneSum;
    a.conflict += x.conflict;
  }
  if (a.events < MIN_EVENTS || !a.articles) return null;
  const avgTone = a.toneSum / a.articles;
  const conflictShare = a.conflict / a.articles;
  // Tone: as before (50 - 6 x tone). Conflict: +/- up to 20 around a typical
  // quarter of coverage being conflict events.
  const instability = Math.max(0, Math.min(100, 50 - avgTone * 6 + 40 * (conflictShare - 0.25)));
  return { volume: a.articles, avgTone: Number(avgTone.toFixed(2)), instability: Math.round(instability) };
}

// ---- files -------------------------------------------------------------------------
async function getBuffer(url: string): Promise<Buffer | null> {
  const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
  if (res.status === 404) return null; // GDELT skips a window now and then
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

/** The single CSV inside a GDELT zip. */
function unzip(buf: Buffer): string {
  if (buf.readUInt32LE(0) !== 0x04034b50) throw new Error('not a zip file');
  const method = buf.readUInt16LE(8);
  const nameLen = buf.readUInt16LE(26);
  const extraLen = buf.readUInt16LE(28);
  const start = 30 + nameLen + extraLen;
  let size = buf.readUInt32LE(18);
  if (!size) {
    const cd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
    size = buf.readUInt32LE(cd + 20);
  }
  const data = buf.subarray(start, start + size);
  return (method === 8 ? inflateRawSync(data) : data).toString('utf8');
}

function aggregate(csv: string): Map<string, Agg> {
  const wanted = new Set(Object.values(FIPS));
  const by = new Map<string, Agg>();
  for (const line of csv.split('\n')) {
    const c = line.split('\t');
    const code = c[COL.country];
    if (!code || !wanted.has(code)) continue;
    const articles = Number(c[COL.articles]) || 1;
    const tone = Number(c[COL.tone]);
    if (!Number.isFinite(tone)) continue;
    const a = by.get(code) ?? by.set(code, { events: 0, articles: 0, toneSum: 0, conflict: 0 }).get(code)!;
    a.events += 1;
    a.articles += articles;
    a.toneSum += tone * articles;
    if (c[COL.quad] === '3' || c[COL.quad] === '4') a.conflict += articles;
  }
  return by;
}

async function addFile(stamp: string): Promise<void> {
  if (files.some((f) => f.stamp === stamp)) return;
  const buf = await getBuffer(`${BASE}${stamp}.export.CSV.zip`);
  if (!buf) return;
  files.push({ stamp, by: aggregate(unzip(buf)) });
  files.sort((a, b) => a.stamp.localeCompare(b.stamp));
  while (files.length > WINDOW) files.shift();
}

const stampOf = (ms: number) => new Date(ms).toISOString().replace(/[-:T]/g, '').slice(0, 14);

async function refresh(): Promise<void> {
  try {
    const index = await (await fetch(INDEX, { signal: AbortSignal.timeout(20000) })).text();
    const latest = index.match(/(\d{14})\.export\.CSV\.zip/)?.[1];
    if (!latest) throw new Error('no export file in lastupdate.txt');
    // Fill the 24-hour window back from the latest file (at start, after a gap).
    const t = Date.UTC(+latest.slice(0, 4), +latest.slice(4, 6) - 1, +latest.slice(6, 8), +latest.slice(8, 10), +latest.slice(10, 12));
    for (let i = WINDOW - 1; i >= 0; i--) {
      const stamp = stampOf(t - i * EVERY_MS);
      if (files.some((f) => f.stamp === stamp)) continue;
      try {
        await addFile(stamp);
      } catch (err) {
        status.error = (err as Error).message;
      }
      if (i) await new Promise((r) => setTimeout(r, 300)); // gentle on the backfill
    }
    status.ok = files.length > 0;
    if (status.ok) {
      status.lastOk = Date.now();
      status.error = null;
    }
  } catch (err) {
    status.ok = files.length > 0;
    status.error = (err as Error).message;
  }
}

let started = false;
export function startGdeltEvents(): void {
  if (started) return;
  started = true;
  void refresh();
  setInterval(() => void refresh(), EVERY_MS);
}
