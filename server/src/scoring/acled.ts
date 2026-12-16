// ACLED (Armed Conflict Location & Event Data) political-violence fatalities per
// country and month, from the public weekly aggregate ACLED publishes on the UN's
// Humanitarian Data Exchange (HDX). UCDP records gang and cartel violence only
// partly (Haiti 2026: UCDP ~170 deaths a quarter, ACLED ~900, the UN ~1,400), so
// the scorer takes the larger of the two monthly figures for verified violence.
// They are never added: both count many of the same events.
//
// Terms, attribution and limits: docs/providers/acled.md. The file is a ~43 MB
// .xlsx; its sheets are read as a stream (the largest is ~310 MB of XML) and only
// the last 15 months are kept. Rebuilt every 3 days, cached in the KV store.
import { Readable } from 'node:stream';
import { createInflateRaw } from 'node:zlib';
import { isoOfName } from './ucdp';
import { BY_ISO3 } from '../world/countryIndex';
import { kvGet, kvSet } from '../world/persist';

const DATASET = 'political-violence-events-and-fatalities';
const KEY = 'baseline:acled:v1';
const TTL = 3 * 86400000;
const STALE_DAYS = 75; // older than this, the figures are not used
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

interface Table {
  builtAt: number;
  /** Data up to this date (from the file name, "as-of-YYYY-MM-DD"). */
  asOf: string;
  source: string;
  /** iso3 → "YYYY-MM" → fatalities. */
  months: Record<string, Record<string, number>>;
}

let table: Table | null = null;
let lastError: string | null = null;

export interface AcledRecent {
  perMonth: number;
  total: number;
  from: string; // YYYY-MM
  to: string;
  asOf: string;
}

/** Fatalities per month over the latest 3 complete months, or null when missing or stale. */
export function acledRecent(iso3: string, now = Date.now()): AcledRecent | null {
  if (!table || now - Date.parse(`${table.asOf}T00:00:00Z`) > STALE_DAYS * 86400000) return null;
  const m = table.months[iso3];
  if (!m) return null;
  // The as-of month is partial unless the data reaches its last days.
  const as = new Date(`${table.asOf}T00:00:00Z`);
  const lastDay = new Date(Date.UTC(as.getUTCFullYear(), as.getUTCMonth() + 1, 0)).getUTCDate();
  let y = as.getUTCFullYear();
  let mo = as.getUTCMonth() + 1;
  if (as.getUTCDate() < lastDay - 2) mo -= 1;
  const keys: string[] = [];
  for (let i = 0; i < 3; i++) {
    if (mo < 1) {
      mo += 12;
      y -= 1;
    }
    keys.push(`${y}-${String(mo).padStart(2, '0')}`);
    mo -= 1;
  }
  if (!keys.some((k) => k in m)) return null;
  const total = keys.reduce((s, k) => s + (m[k] ?? 0), 0);
  return { perMonth: total / 3, total, from: keys[2], to: keys[0], asOf: table.asOf };
}

export function acledStatus() {
  return table ? { countries: Object.keys(table.months).length, asOf: table.asOf, builtAt: table.builtAt, error: lastError } : lastError ? { error: lastError } : null;
}

// ---- download ------------------------------------------------------------------
async function currentFile(): Promise<{ url: string; asOf: string } | null> {
  // HDX answers 406 to some custom User-Agent strings: the default is sent.
  const res = await fetch(`https://data.humdata.org/api/3/action/package_show?id=${DATASET}`, { signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`HDX http ${res.status}`);
  const j = (await res.json()) as { result?: { resources?: { name?: string; url?: string; format?: string }[] } };
  const r = j.result?.resources?.find((x) => x.format?.toUpperCase() === 'XLSX' && x.url);
  if (!r?.url) return null;
  const asOf = r.name?.match(/as-of-(\d{4}-\d{2}-\d{2})/)?.[1] ?? new Date().toISOString().slice(0, 10);
  return { url: r.url, asOf };
}

// ---- xlsx (zip of XML) read as a stream ------------------------------------------
interface Entry {
  name: string;
  method: number;
  size: number;
  offset: number; // local header
}
function entries(buf: Buffer): Entry[] {
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocd < 0) throw new Error('not a zip file');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const out: Entry[] = [];
  for (let i = 0; i < count && buf.readUInt32LE(p) === 0x02014b50; i++) {
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    out.push({
      name: buf.toString('utf8', p + 46, p + 46 + nameLen),
      method: buf.readUInt16LE(p + 10),
      size: buf.readUInt32LE(p + 20),
      offset: buf.readUInt32LE(p + 42),
    });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

// A cell: inline text (<is><t>), a value (<v>), or a shared-string index (t="s").
const cellRe = /<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>(?:<is><t[^>]*>([^<]*)<\/t><\/is>|<v>([^<]*)<\/v>)?<\/c>)/g;
const unescape = (s: string) =>
  s.replace(/&(amp|lt|gt|quot|apos);/g, (_m, e: string) => ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" })[e]!);

/** Streams one zip entry and calls `each` with every complete <tag>…</tag> element. */
async function readElements(buf: Buffer, e: Entry, tag: string, each: (xml: string) => void): Promise<void> {
  const nameLen = buf.readUInt16LE(e.offset + 26);
  const extraLen = buf.readUInt16LE(e.offset + 28);
  const start = e.offset + 30 + nameLen + extraLen;
  const data = buf.subarray(start, start + e.size);
  const src = Readable.from([data]);
  const stream = e.method === 8 ? src.pipe(createInflateRaw()) : src;
  let tail = '';
  for await (const chunk of stream) {
    const text = tail + (chunk as Buffer).toString('utf8');
    let last = 0;
    const open = `<${tag}`;
    const close = `</${tag}>`;
    for (let i = text.indexOf(open, last); i >= 0; i = text.indexOf(open, last)) {
      const end = text.indexOf(close, i);
      if (end < 0) break;
      each(text.slice(i, end));
      last = end + close.length;
    }
    tail = text.slice(last);
  }
}

/** Streams one worksheet and calls `row` with each row as column letter → text. */
async function readSheet(buf: Buffer, e: Entry, shared: string[], row: (cells: Record<string, string>) => void): Promise<void> {
  await readElements(buf, e, 'row', (body) => {
    const cells: Record<string, string> = {};
    cellRe.lastIndex = 0;
    for (let m = cellRe.exec(body); m; m = cellRe.exec(body)) {
      const v = m[3] ?? m[4] ?? '';
      cells[m[1]] = unescape(/\bt="s"/.test(m[2]) ? (shared[Number(v)] ?? '') : v);
    }
    row(cells);
  });
}

/** The shared-string table, when the workbook has one (this file writes text inline). */
async function readShared(buf: Buffer, list: Entry[]): Promise<string[]> {
  const e = list.find((x) => x.name === 'xl/sharedStrings.xml');
  const out: string[] = [];
  if (e) await readElements(buf, e, 'si', (si) => out.push([...si.matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map((m) => m[1]).join('')));
  return out;
}

async function build(): Promise<Table | null> {
  const file = await currentFile();
  if (!file) return null;
  const res = await fetch(file.url, { signal: AbortSignal.timeout(240000) });
  if (!res.ok) throw new Error(`HDX download http ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const fromYear = new Date().getUTCFullYear() - 1;
  const months: Table['months'] = {};
  let rows = 0;
  const list = entries(buf);
  const shared = await readShared(buf, list);
  for (const e of list.filter((x) => /^xl\/worksheets\/sheet\d+\.xml$/.test(x.name))) {
    let col: Record<string, string> | null = null; // header name → column letter
    let skip = false;
    await readSheet(buf, e, shared, (cells) => {
      if (skip) return;
      if (!col) {
        const byName = Object.fromEntries(Object.entries(cells).map(([k, v]) => [v.trim().toLowerCase(), k]));
        if (!byName.fatalities || !byName.month || !byName.year) {
          skip = true; // the terms-of-use sheet
          return;
        }
        col = byName;
        return;
      }
      const year = Number(cells[col.year]);
      if (!(year >= fromYear)) return;
      const mo = MONTHS.indexOf((cells[col.month] ?? '').trim().toLowerCase()) + 1;
      const deaths = Number(cells[col.fatalities]);
      if (!mo || !Number.isFinite(deaths)) return;
      const iso = (col.iso3 && BY_ISO3[cells[col.iso3]] ? cells[col.iso3] : null) ?? isoOfName(cells[col.country] ?? '');
      if (!iso) return;
      const k = `${year}-${String(mo).padStart(2, '0')}`;
      const m = (months[iso] ??= {});
      m[k] = (m[k] ?? 0) + deaths;
      rows++;
    });
  }
  if (rows < 1000) throw new Error(`only ${rows} rows read`);
  return { builtAt: Date.now(), asOf: file.asOf, source: file.url, months };
}

// ---- load / rebuild ------------------------------------------------------------------
export async function loadAcled(): Promise<void> {
  const cached = await kvGet<Table>(KEY);
  if (cached?.value) table = cached.value;
  if (cached && Date.now() - cached.updatedAt < TTL) return;
  void rebuild();
}

let building = false;
async function rebuild(): Promise<void> {
  if (building) return;
  building = true;
  try {
    const started = Date.now();
    const fresh = await build();
    if (fresh) {
      table = fresh;
      await kvSet(KEY, fresh);
      console.log(`[acled] fatalities for ${Object.keys(fresh.months).length} countries, data to ${fresh.asOf} (${Math.round((Date.now() - started) / 1000)} s)`);
    }
  } catch (err) {
    lastError = (err as Error).message;
    console.error('[acled] build failed', lastError);
  } finally {
    building = false;
  }
}
