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

class PostgresStore implements Store {
  kind = 'postgres' as const;
  private pool: pg.Pool;

  constructor(connectionString: string) {
    const ssl =
      process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : undefined;
    this.pool = new pg.Pool({ connectionString, ssl });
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

  constructor(file: string) {
    this.file = file;
  }

  async init(): Promise<void> {
    try {
      this.data = JSON.parse(await fs.readFile(this.file, 'utf8'));
    } catch {
      this.data = {};
      await this.persist();
    }
  }

  private async persist(): Promise<void> {
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    await fs.writeFile(this.file, JSON.stringify(this.data, null, 2));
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
  private kvFile() {
    return path.join(path.dirname(this.file), 'kv.json');
  }
  private async loadKV() {
    if (this.kv) return this.kv;
    try {
      this.kv = JSON.parse(await fs.readFile(this.kvFile(), 'utf8'));
    } catch {
      this.kv = {};
    }
    return this.kv!;
  }

  async getKV<T>(key: string): Promise<{ value: T; updatedAt: number } | null> {
    const kv = await this.loadKV();
    return (kv[key] as { value: T; updatedAt: number } | undefined) ?? null;
  }

  async setKV(key: string, value: unknown): Promise<void> {
    const kv = await this.loadKV();
    kv[key] = { value, updatedAt: Date.now() };
    await fs.mkdir(path.dirname(this.kvFile()), { recursive: true });
    await fs.writeFile(this.kvFile(), JSON.stringify(kv));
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
