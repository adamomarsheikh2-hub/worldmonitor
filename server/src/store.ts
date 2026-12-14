// Persistence layer for the single principal's "My List".
// Uses Postgres when DATABASE_URL is set (Railway), else a local JSON file for dev.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import pg from 'pg';

export interface Mark {
  saved: boolean;
  prio: boolean;
  note: string | null;
}

/** Shape the frontend consumes: id -> true maps (+ id -> note). */
export interface MarkMaps {
  saved: Record<string, true>;
  prio: Record<string, true>;
  notes: Record<string, string>;
}

export interface Store {
  init(): Promise<void>;
  getAll(): Promise<MarkMaps>;
  setMark(id: string, patch: Partial<Mark>): Promise<MarkMaps>;
  /** Small key/value cache that survives restarts (AI briefs etc.). */
  getKV<T>(key: string): Promise<{ value: T; updatedAt: number } | null>;
  setKV(key: string, value: unknown): Promise<void>;
  kind: 'postgres' | 'json-file';
}

function toMaps(entries: [string, Mark][]): MarkMaps {
  const maps: MarkMaps = { saved: {}, prio: {}, notes: {} };
  for (const [id, m] of entries) {
    if (m.saved) maps.saved[id] = true;
    if (m.prio) maps.prio[id] = true;
    if (m.note) maps.notes[id] = m.note;
  }
  return maps;
}

function merge(cur: Mark, patch: Partial<Mark>): Mark {
  return {
    saved: patch.saved ?? cur.saved,
    prio: patch.prio ?? cur.prio,
    note: patch.note !== undefined ? patch.note : cur.note,
  };
}

const EMPTY: Mark = { saved: false, prio: false, note: null };

/** Timeouts for every pg Pool: a database that accepts TCP but never answers
 *  must fail fast instead of hanging boot or a request forever. */
export const PG_TIMEOUTS = {
  connectionTimeoutMillis: 10_000,
  query_timeout: 60_000,
  statement_timeout: 60_000,
  idleTimeoutMillis: 30_000,
} as const;

/** Run a boot step that talks to the database, retrying transient failures
 *  (2 s, 5 s, 10 s back-off) before the caller falls back to local storage. */
export async function withDbRetry<T>(label: string, fn: () => Promise<T>, delays = [2000, 5000, 10000]): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (err) {
      if (i >= delays.length) throw err;
      console.error(`[${label}] database not ready (attempt ${i + 1}), retrying in ${delays[i] / 1000}s:`, (err as Error).message);
      await new Promise((r) => setTimeout(r, delays[i]));
    }
  }
}

/** Read a JSON file. Missing → null. Unparseable → the file is kept as
 *  `<file>.corrupt-<time>` so the data can be recovered, then null. */
async function readJson<T>(file: string): Promise<T | null> {
  let text: string;
  try {
    text = await fs.readFile(file, 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw err;
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    const backup = `${file}.corrupt-${Date.now()}`;
    await fs.copyFile(file, backup).catch(() => {});
    console.error(`[store] ${path.basename(file)} is not valid JSON; kept a copy at ${backup}`);
    return null;
  }
}

/** Atomic write: temp file + rename, so a crash mid-write can't leave half a file. */
async function writeJsonAtomic(file: string, data: unknown, pretty = false): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(tmp, pretty ? JSON.stringify(data, null, 2) : JSON.stringify(data));
  await fs.rename(tmp, file);
}

class PostgresStore implements Store {
  kind = 'postgres' as const;
  private pool: pg.Pool;

  constructor(connectionString: string) {
    const ssl =
      process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : undefined;
    this.pool = new pg.Pool({ connectionString, ssl, ...PG_TIMEOUTS });
    // An idle client dropping (DB restart, network blip) must not crash the process.
    this.pool.on('error', (err) => console.error('[store] idle Postgres client error', err.message));
  }

  async init(): Promise<void> {
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS list_marks (
        news_id    TEXT PRIMARY KEY,
        saved      BOOLEAN NOT NULL DEFAULT FALSE,
        prio       BOOLEAN NOT NULL DEFAULT FALSE,
        note       TEXT,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS kv_store (
        key        TEXT PRIMARY KEY,
        value      JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);
  }

  async getKV<T>(key: string): Promise<{ value: T; updatedAt: number } | null> {
    const { rows } = await this.pool.query<{ value: T; updated_at: Date }>(
      'SELECT value, updated_at FROM kv_store WHERE key = $1',
      [key],
    );
    return rows[0] ? { value: rows[0].value, updatedAt: rows[0].updated_at.getTime() } : null;
  }

  async setKV(key: string, value: unknown): Promise<void> {
    await this.pool.query(
      `INSERT INTO kv_store (key, value, updated_at) VALUES ($1, $2, now())
       ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = now()`,
      [key, JSON.stringify(value)],
    );
  }

  async getAll(): Promise<MarkMaps> {
    const { rows } = await this.pool.query<{
      news_id: string;
      saved: boolean;
      prio: boolean;
      note: string | null;
    }>('SELECT news_id, saved, prio, note FROM list_marks');
    return toMaps(rows.map((r) => [r.news_id, { saved: r.saved, prio: r.prio, note: r.note }]));
  }

  async setMark(id: string, patch: Partial<Mark>): Promise<MarkMaps> {
    const { rows } = await this.pool.query<{ saved: boolean; prio: boolean; note: string | null }>(
      'SELECT saved, prio, note FROM list_marks WHERE news_id = $1',
      [id],
    );
    const next = merge(rows[0] ?? EMPTY, patch);
    await this.pool.query(
      `INSERT INTO list_marks (news_id, saved, prio, note, updated_at)
       VALUES ($1, $2, $3, $4, now())
       ON CONFLICT (news_id)
       DO UPDATE SET saved = $2, prio = $3, note = $4, updated_at = now()`,
      [id, next.saved, next.prio, next.note],
    );
    return this.getAll();
  }
}

class JsonFileStore implements Store {
  kind = 'json-file' as const;
  private file: string;
  private data: Record<string, Mark> = {};
  // Writes are chained so two concurrent saves can't interleave on disk.
  private writes: Promise<void> = Promise.resolve();

  constructor(file: string) {
    this.file = file;
  }

  async init(): Promise<void> {
    const data = await readJson<Record<string, Mark>>(this.file);
    this.data = data && typeof data === 'object' ? data : {};
    if (!data) await this.persist();
  }

  private serial(fn: () => Promise<void>): Promise<void> {
    const next = this.writes.then(fn, fn);
    this.writes = next.catch(() => {});
    return next;
  }

  private persist(): Promise<void> {
    return this.serial(() => writeJsonAtomic(this.file, this.data, true));
  }

  async getAll(): Promise<MarkMaps> {
    return toMaps(Object.entries(this.data));
  }

  async setMark(id: string, patch: Partial<Mark>): Promise<MarkMaps> {
    this.data[id] = merge(this.data[id] ?? EMPTY, patch);
    await this.persist();
    return toMaps(Object.entries(this.data));
  }

  private kv: Record<string, { value: unknown; updatedAt: number }> | null = null;
  private kvLoading: Promise<Record<string, { value: unknown; updatedAt: number }>> | null = null;
  private kvFile() {
    return path.join(path.dirname(this.file), 'kv.json');
  }
  private loadKV() {
    if (this.kv) return Promise.resolve(this.kv);
    this.kvLoading ??= readJson<Record<string, { value: unknown; updatedAt: number }>>(this.kvFile())
      .catch(() => null)
      .then((kv) => (this.kv = kv && typeof kv === 'object' ? kv : {}));
    return this.kvLoading;
  }

  async getKV<T>(key: string): Promise<{ value: T; updatedAt: number } | null> {
    const kv = await this.loadKV();
    return (kv[key] as { value: T; updatedAt: number } | undefined) ?? null;
  }

  async setKV(key: string, value: unknown): Promise<void> {
    const kv = await this.loadKV();
    kv[key] = { value, updatedAt: Date.now() };
    await this.serial(() => writeJsonAtomic(this.kvFile(), kv));
  }
}

function jsonStore(): Store {
  return new JsonFileStore(path.join(process.cwd(), 'server', '.data', 'list.json'));
}

export function createStore(preferPostgres = true): Store {
  const url = process.env.DATABASE_URL;
  if (preferPostgres && url) return new PostgresStore(url);
  return jsonStore();
}
