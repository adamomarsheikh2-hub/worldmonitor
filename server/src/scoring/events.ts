// Events table (threat score design, phases 1–2): every source writes events
// here and the scorer reads only from it, so each point of a score traces to a
// stored event with its source and evidence link. Postgres on Railway; an
// in-memory store (bounded, not persisted) for local dev without a database.
//
// Retention: 35 days — enough for the 28-day per-country medians (phase 2).
import pg from 'pg';
import { PG_TIMEOUTS, withDbRetry } from '../store';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import type { Channel, Facts } from './rules';
import { hazardKindSql, historyKey } from './hazardKinds';

export type SourceType = 'publisher' | 'gnews' | 'gdacs';

export interface EventRow {
  id: string;
  ts: number; // published
  seen: number; // first stored
  iso3: string;
  source: string; // publisher name / 'Google News' / 'GDACS'
  sourceType: SourceType;
  reliability: number;
  channel: Channel;
  severity: 0 | 1 | 2 | 3;
  clusterId: string;
  eventKey: string | null; // real-world event label from fact extraction
  title: string;
  url: string | null;
  textHash: string;
  rule: string;
  facts: Facts | null;
}

export const RETENTION_DAYS = 35;

export const eventId = (sourceType: string, urlOrTitle: string, iso3: string) =>
  `${createHash('sha1').update(`${sourceType}|${urlOrTitle}`).digest('hex').slice(0, 20)}:${iso3}`;

/** Daily totals for one country and channel (story-level, deduplicated). */
export interface DailyRow {
  iso3: string;
  channel: Channel;
  day: string; // YYYY-MM-DD
  weight: number; // Σ severity/3 × reliability over stories that day
  stories: number;
}

interface Backend {
  init(): Promise<void>;
  insert(rows: EventRow[]): Promise<number>;
  updateFacts(clusterId: string, upd: { channel: Channel; severity: number; rule: string; facts: Facts; eventKey: string | null }): Promise<void>;
  /** Events in a time range (all countries). */
  since(fromMs: number): Promise<EventRow[]>;
  byCluster(clusterId: string): Promise<EventRow[]>;
  /** Re-classify specific events (e.g. facts say the story is about another country). */
  setClass(ids: string[], channel: Channel, severity: number, rule: string): Promise<void>;
  /** Clusters from the last hours, for seeding de-duplication and extracted facts at boot. */
  recentClusters(fromMs: number): Promise<{ clusterId: string; title: string; ts: number; facts: Facts | null; eventKey: string | null }[]>;
  daily(fromMs: number, toMs: number): Promise<DailyRow[]>;
  /** When the collector first stored anything (ms), or null when empty. */
  firstSeen(): Promise<number | null>;
  prune(): Promise<number>;
  kind: 'postgres' | 'memory';
}

// ---- Postgres ----------------------------------------------------------------
class PgEvents implements Backend {
  kind = 'postgres' as const;
  private pool: pg.Pool;
  constructor(url: string) {
    const ssl = process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : undefined;
    this.pool = new pg.Pool({ connectionString: url, ssl, max: 4, ...PG_TIMEOUTS });
    this.pool.on('error', (err) => console.error('[events] idle client error', err.message));
  }
  async init(): Promise<void> {
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS events (
        id           TEXT PRIMARY KEY,
        ts           TIMESTAMPTZ NOT NULL,
        seen         TIMESTAMPTZ NOT NULL DEFAULT now(),
        iso3         TEXT NOT NULL,
        source       TEXT NOT NULL,
        source_type  TEXT NOT NULL,
        reliability  REAL NOT NULL,
        channel      TEXT NOT NULL,
        severity     SMALLINT NOT NULL,
        cluster_id   TEXT NOT NULL,
        event_key    TEXT,
        title        TEXT NOT NULL,
        url          TEXT,
        text_hash    TEXT NOT NULL,
        rule         TEXT NOT NULL,
        facts        JSONB
      );
      CREATE INDEX IF NOT EXISTS events_iso3_ts ON events (iso3, ts);
      CREATE INDEX IF NOT EXISTS events_ts ON events (ts);
      CREATE INDEX IF NOT EXISTS events_cluster ON events (cluster_id);
    `);
  }
  async insert(rows: EventRow[]): Promise<number> {
    if (!rows.length) return 0;
    let added = 0;
    // Chunked multi-row insert; existing ids are left alone (first sighting wins).
    for (let i = 0; i < rows.length; i += 200) {
      const chunk = rows.slice(i, i + 200);
      const vals: unknown[] = [];
      const ph = chunk.map((r, j) => {
        const b = j * 15;
        vals.push(
          r.id, new Date(r.ts), r.iso3, r.source, r.sourceType, r.reliability, r.channel, r.severity,
          r.clusterId, r.eventKey, r.title, r.url, r.textHash, r.rule, r.facts ? JSON.stringify(r.facts) : null,
        );
        return `(${Array.from({ length: 15 }, (_, k) => `$${b + k + 1}`).join(',')})`;
      });
      const res = await this.pool.query(
        `INSERT INTO events (id, ts, iso3, source, source_type, reliability, channel, severity, cluster_id, event_key, title, url, text_hash, rule, facts)
         VALUES ${ph.join(',')} ON CONFLICT (id) DO NOTHING`,
        vals,
      );
      added += res.rowCount ?? 0;
    }
    return added;
  }
  async updateFacts(clusterId: string, u: { channel: Channel; severity: number; rule: string; facts: Facts; eventKey: string | null }): Promise<void> {
    await this.pool.query(
      `UPDATE events SET channel = $2, severity = $3, rule = $4, facts = $5, event_key = $6 WHERE cluster_id = $1`,
      [clusterId, u.channel, u.severity, u.rule, JSON.stringify(u.facts), u.eventKey],
    );
  }
  async since(fromMs: number): Promise<EventRow[]> {
    const res = await this.pool.query(`SELECT * FROM events WHERE ts >= $1`, [new Date(fromMs)]);
    return res.rows.map(fromDb);
  }
  async byCluster(clusterId: string): Promise<EventRow[]> {
    const res = await this.pool.query(`SELECT * FROM events WHERE cluster_id = $1`, [clusterId]);
    return res.rows.map(fromDb);
  }
  async setClass(ids: string[], channel: Channel, severity: number, rule: string): Promise<void> {
    if (!ids.length) return;
    await this.pool.query(`UPDATE events SET channel = $2, severity = $3, rule = $4 WHERE id = ANY($1)`, [ids, channel, severity, rule]);
  }
  async recentClusters(fromMs: number) {
    const res = await this.pool.query(
      `SELECT DISTINCT ON (cluster_id) cluster_id, title, ts, facts, event_key FROM events
        WHERE ts >= $1 ORDER BY cluster_id, (facts IS NULL), ts`,
      [new Date(fromMs)],
    );
    return res.rows.map((r) => ({
      clusterId: r.cluster_id as string,
      title: r.title as string,
      ts: new Date(r.ts).getTime(),
      facts: (r.facts ?? null) as Facts | null,
      eventKey: (r.event_key ?? null) as string | null,
    }));
  }
  async daily(fromMs: number, toMs: number): Promise<DailyRow[]> {
    // One row per story before summing, so repeats count once. News-reported
    // hazards of a known kind count once per country, kind and day (see
    // hazardKinds.historyKey), matching how the scorer groups incidents.
    const kind = hazardKindSql('title');
    const grouped = `SELECT iso3, channel, to_char(day, 'YYYY-MM-DD') AS day, SUM(w)::float AS weight, COUNT(*)::int AS stories FROM (
         SELECT DISTINCT ON (iso3, gkey) iso3, channel, day, w FROM (
           SELECT iso3, channel, date_trunc('day', ts AT TIME ZONE 'UTC') AS day, severity / 3.0 * reliability AS w, severity, reliability,
                  CASE WHEN channel = 'hazard' AND source_type <> 'gdacs' AND (${kind}) <> 'other'
                       THEN 'hz:' || (${kind}) || ':' || to_char(ts AT TIME ZONE 'UTC', 'YYYY-MM-DD')
                       ELSE COALESCE(event_key, cluster_id) END AS gkey
             FROM events WHERE ts >= $1 AND ts < $2
         ) g
         ORDER BY iso3, gkey, severity DESC, reliability DESC
       ) s GROUP BY iso3, channel, day`;
    // Previous query (no hazard grouping), kept as a fallback so a query error
    // can never stop scoring.
    const plain = `SELECT iso3, channel, to_char(day, 'YYYY-MM-DD') AS day, SUM(w)::float AS weight, COUNT(*)::int AS stories FROM (
         SELECT DISTINCT ON (iso3, COALESCE(event_key, cluster_id))
                iso3, channel, date_trunc('day', ts AT TIME ZONE 'UTC') AS day, severity / 3.0 * reliability AS w
           FROM events WHERE ts >= $1 AND ts < $2
          ORDER BY iso3, COALESCE(event_key, cluster_id), severity DESC, reliability DESC
       ) s GROUP BY iso3, channel, day`;
    const params = [new Date(fromMs), new Date(toMs)];
    const res = await this.pool.query(grouped, params).catch((e) => {
      console.warn('[events] grouped daily history failed, using plain query:', e?.message ?? e);
      return this.pool.query(plain, params);
    });
    return res.rows.map((r) => ({ iso3: r.iso3, channel: r.channel, day: r.day, weight: Number(r.weight), stories: Number(r.stories) }));
  }
  async firstSeen(): Promise<number | null> {
    const res = await this.pool.query(`SELECT MIN(seen) AS m FROM events`);
    return res.rows[0]?.m ? new Date(res.rows[0].m).getTime() : null;
  }
  async prune(): Promise<number> {
    const res = await this.pool.query(`DELETE FROM events WHERE ts < now() - interval '${RETENTION_DAYS} days'`);
    return res.rowCount ?? 0;
  }
}

function fromDb(r: Record<string, any>): EventRow {
  return {
    id: r.id,
    ts: new Date(r.ts).getTime(),
    seen: new Date(r.seen).getTime(),
    iso3: r.iso3,
    source: r.source,
    sourceType: r.source_type,
    reliability: Number(r.reliability),
    channel: r.channel,
    severity: Number(r.severity) as 0 | 1 | 2 | 3,
    clusterId: r.cluster_id,
    eventKey: r.event_key ?? null,
    title: r.title,
    url: r.url,
    textHash: r.text_hash,
    rule: r.rule,
    facts: r.facts ?? null,
  };
}

// ---- memory (local dev) --------------------------------------------------------
const MEM_MAX_ROWS = 60000;

class MemEvents implements Backend {
  kind = 'memory' as const;
  private rows = new Map<string, EventRow>();
  // Local development only: EVENTS_FILE keeps the memory store across restarts.
  private file = process.env.DATABASE_URL ? null : process.env.EVENTS_FILE || null;
  private saveTimer: NodeJS.Timeout | null = null;
  async init(): Promise<void> {
    if (!this.file) return;
    try {
      for (const r of JSON.parse(readFileSync(this.file, 'utf8')) as EventRow[]) this.rows.set(r.id, r);
      console.log(`[events] loaded ${this.rows.size} events from ${this.file}`);
    } catch {
      /* no file yet */
    }
  }
  private persist(): void {
    if (!this.file || this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      try {
        writeFileSync(this.file!, JSON.stringify([...this.rows.values()]));
      } catch (err) {
        console.error('[events] save failed', (err as Error).message);
      }
    }, 5000);
  }
  async insert(rows: EventRow[]): Promise<number> {
    let added = 0;
    for (const r of rows) {
      if (this.rows.has(r.id)) continue;
      this.rows.set(r.id, r);
      added++;
    }
    if (this.rows.size > MEM_MAX_ROWS) await this.prune();
    if (added) this.persist();
    return added;
  }
  async updateFacts(clusterId: string, u: { channel: Channel; severity: number; rule: string; facts: Facts; eventKey: string | null }): Promise<void> {
    this.persist();
    for (const r of this.rows.values()) {
      if (r.clusterId !== clusterId) continue;
      r.channel = u.channel;
      r.severity = u.severity as 0 | 1 | 2 | 3;
      r.rule = u.rule;
      r.facts = u.facts;
      r.eventKey = u.eventKey;
    }
  }
  async since(fromMs: number): Promise<EventRow[]> {
    return [...this.rows.values()].filter((r) => r.ts >= fromMs);
  }
  async byCluster(clusterId: string): Promise<EventRow[]> {
    return [...this.rows.values()].filter((r) => r.clusterId === clusterId);
  }
  async setClass(ids: string[], channel: Channel, severity: number, rule: string): Promise<void> {
    this.persist();
    for (const id of ids) {
      const r = this.rows.get(id);
      if (!r) continue;
      r.channel = channel;
      r.severity = severity as 0 | 1 | 2 | 3;
      r.rule = rule;
    }
  }
  async recentClusters(fromMs: number) {
    const out = new Map<string, { clusterId: string; title: string; ts: number; facts: Facts | null; eventKey: string | null }>();
    for (const r of this.rows.values()) {
      if (r.ts < fromMs) continue;
      const have = out.get(r.clusterId);
      if (!have || (!have.facts && r.facts)) out.set(r.clusterId, { clusterId: r.clusterId, title: r.title, ts: r.ts, facts: r.facts, eventKey: r.eventKey });
    }
    return [...out.values()];
  }
  async daily(fromMs: number, toMs: number): Promise<DailyRow[]> {
    const best = new Map<string, EventRow>();
    for (const r of this.rows.values()) {
      if (r.ts < fromMs || r.ts >= toMs) continue;
      const k = historyKey(r);
      const b = best.get(k);
      if (!b || r.severity > b.severity || (r.severity === b.severity && r.reliability > b.reliability)) best.set(k, r);
    }
    const sums = new Map<string, DailyRow>();
    for (const r of best.values()) {
      const day = new Date(r.ts).toISOString().slice(0, 10);
      const k = `${r.iso3}|${r.channel}|${day}`;
      const s = sums.get(k) ?? { iso3: r.iso3, channel: r.channel, day, weight: 0, stories: 0 };
      s.weight += (r.severity / 3) * r.reliability;
      s.stories += 1;
      sums.set(k, s);
    }
    return [...sums.values()];
  }
  async firstSeen(): Promise<number | null> {
    let m: number | null = null;
    for (const r of this.rows.values()) if (m == null || r.seen < m) m = r.seen;
    return m;
  }
  async prune(): Promise<number> {
    const cut = Date.now() - RETENTION_DAYS * 86400000;
    let n = 0;
    for (const [id, r] of this.rows) if (r.ts < cut) (this.rows.delete(id), n++);
    // Hard cap: without Postgres this is the whole history, so the oldest rows
    // go first once it gets too big to hold in memory.
    if (this.rows.size > MEM_MAX_ROWS) {
      const oldest = [...this.rows.values()].sort((a, b) => a.ts - b.ts).slice(0, this.rows.size - Math.floor(MEM_MAX_ROWS * 0.9));
      for (const r of oldest) (this.rows.delete(r.id), n++);
    }
    return n;
  }
}

let backend: Backend | null = null;

export async function initEvents(): Promise<Backend> {
  if (backend) return backend;
  const url = process.env.DATABASE_URL;
  const b: Backend = url ? new PgEvents(url) : new MemEvents();
  try {
    await (url ? withDbRetry('events', () => b.init()) : b.init());
    backend = b;
  } catch (err) {
    console.error('[events] Postgres init failed, using memory:', (err as Error).message);
    backend = new MemEvents();
  }
  console.log(`[events] store: ${backend.kind}`);
  return backend;
}

export function events(): Backend {
  if (!backend) throw new Error('events store not initialised');
  return backend;
}
