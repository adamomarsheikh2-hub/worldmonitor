// Country threat score v1 (threat score design, phase 3), every 15 minutes.
//
//   Score = 0.35 × Baseline + 0.65 × Live
//   Live  = max(weighted mean, 0.85 × strongest channel)            (method threat-v1.0)
//   weighted mean = 0.40 Conflict + 0.20 Hazard + 0.20 Unrest + 0.20 News
//
// The strongest-channel floor is a deliberate departure from the design doc's
// plain weighted sum: with it, a full-scale war or a Red-alert disaster can
// carry a country to High on its own instead of topping out near 55. Points
// are shared between channels in proportion to their weighted values, so the
// breakdown still adds up exactly to the score.
//
// Baseline: World Bank political stability (baseline.ts). Each live channel
// (0–100) takes the larger of two readings, never their sum:
//   - escalation: last 24 h against the country's own median day of the
//     previous 28 (r = (today + k) / (median + k); 0 at r ≤ 1.25, log scale up
//     to 100 at r = 7.5) — needs 5+ days of history;
//   - sustained: the channel's severity-weighted share of the country's stories
//     over 7 days (3-day half-life), on a saturating curve (share 0.05 → 46,
//     0.10 → 71, 0.20 → 92), so long wars read high even when nothing is
//     "new" and most of their coverage is diplomacy.
// Hazard also takes an official reading from current GDACS alerts.
// News is the escalation reading on total coverage (attention surges).
//
// Stories, not headlines: events are de-duplicated by extracted event label or
// title cluster first. Each story counts severity/3 × source reliability ×
// recency. Channels with no data are "unknown" — the live weights are
// re-spread over the known channels and confidence drops; nothing counts as
// calm by default. Every run saves a snapshot with the breakdown.
//
// Military, cyber, Telegram corroboration, de-escalation, smoothing: phase 4.
import pg from 'pg';
import { TRACKED, BY_ISO3 } from '../world/countryIndex';
import { kvGet, kvSet } from '../world/persist';
import { baselineFor } from './baseline';
import { events, type DailyRow, type EventRow } from './events';
import { activeAlert } from './gdacs';
import { onEventsChanged } from './pipeline';
import type { Channel } from './rules';

export const METHOD_VERSION = 'threat-v1.0';
const EVERY_MS = 15 * 60 * 1000;
const B_WEIGHT = 0.35;
const L_WEIGHT = 0.65;
export type LiveChannel = 'conflict' | 'hazard' | 'unrest' | 'news';
export const LIVE_WEIGHTS: Record<LiveChannel, number> = { conflict: 0.4, hazard: 0.2, unrest: 0.2, news: 0.2 };
const K = 1; // escalation smoothing constant (weighted story units)
const SUSTAINED_SCALE = 0.08; // reading = 100 × (1 − e^(−share / 0.08))
const DOMINANT = 0.85; // live evidence is at least 85% of the strongest channel
const SUSTAINED_FLOOR = 15; // about a quiet country's weekly volume: one story can't fill its coverage
const MIN_HISTORY_DAYS = 5;
const HALF_LIFE_SUSTAINED = 72; // hours
const HALF_LIFE_RECENT = 12; // hours
const GDACS_READING = { Green: 15, Orange: 55, Red: 90 } as const;

export interface Evidence {
  title: string;
  url: string | null;
  source: string;
  ts: number;
  severity: number;
  rule: string;
}

export interface ChannelResult {
  key: LiveChannel;
  value: number | null; // null = unknown
  points: number;
  reading: 'escalation' | 'sustained' | 'official alert' | 'quiet' | 'unknown';
  detail: string;
  evidence: Evidence[];
}

export interface Breakdown {
  methodVersion: string;
  asOf: number;
  baseline: { value: number; points: number; source: string; estimated: boolean };
  channels: ChannelResult[];
  confidence: { value: number; label: 'High' | 'Medium' | 'Low'; notes: string[] };
  historyDays: number;
  stories7d: number;
}

export interface CountryScore {
  iso3: string;
  score: number;
  level: 'Severe' | 'High' | 'Elevated' | 'Guarded' | 'Stable';
  breakdown: Breakdown;
  /** Share of the last 7 days' stories per channel, % (for the old split bars and briefs). */
  shares: Record<Channel, number>;
}

/** Bands from the design doc (Critical 80 / High 65 / Elevated 50 / Guarded 30), app's names. */
export function bandFor(score: number): CountryScore['level'] {
  if (score >= 80) return 'Severe';
  if (score >= 65) return 'High';
  if (score >= 50) return 'Elevated';
  if (score >= 30) return 'Guarded';
  return 'Stable';
}

const latest = new Map<string, CountryScore>();
let lastRun: number | null = null;
let lastDurationMs = 0;
let running = false;
let applyHook: ((s: CountryScore) => void) | null = null;
let lastSweptFor: (iso3: string) => number | null = () => null;

export function scoreFor(iso3: string): CountryScore | undefined {
  return latest.get(iso3);
}
export function scorerStatus() {
  return { methodVersion: METHOD_VERSION, lastRun, lastDurationMs, countries: latest.size, store: snapshotKind };
}

/** The sweep registers how scores reach the pulses, and when each country was last fetched. */
export function bindScores(apply: (s: CountryScore) => void, lastSwept: (iso3: string) => number | null): void {
  applyHook = apply;
  lastSweptFor = lastSwept;
}

// ---- helpers -----------------------------------------------------------------
const decay = (ageH: number, half: number) => Math.pow(0.5, Math.max(0, ageH) / half);

interface Story {
  key: string;
  channel: Channel;
  severity: number;
  reliability: number;
  ts: number;
  sourceTypes: Set<string>;
  top: EventRow;
}

/** One entry per real-world story for a country: highest severity, earliest time. */
function storiesOf(rows: EventRow[]): Story[] {
  const by = new Map<string, Story>();
  for (const r of rows) {
    const key = r.eventKey ?? r.clusterId;
    const s = by.get(key);
    if (!s) {
      by.set(key, { key, channel: r.channel, severity: r.severity, reliability: r.reliability, ts: r.ts, sourceTypes: new Set([r.sourceType]), top: r });
      continue;
    }
    s.sourceTypes.add(r.sourceType);
    s.ts = Math.min(s.ts, r.ts);
    s.reliability = Math.max(s.reliability, r.reliability);
    if (r.severity > s.severity || (r.severity === s.severity && r.reliability > s.top.reliability)) {
      s.severity = r.severity;
      s.channel = r.channel;
      s.top = r;
    }
  }
  return [...by.values()];
}

function median(xs: number[]): number {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function escalationReading(today: number, med: number): number {
  const r = (today + K) / (med + K);
  if (r <= 1.25) return 0;
  return Math.min(100, (100 * Math.log(r / 1.25)) / Math.log(6));
}

/** Integer points that add up exactly to the rounded total (largest remainder). */
function apportion(parts: number[]): number[] {
  const total = Math.round(parts.reduce((a, b) => a + b, 0));
  const floors = parts.map(Math.floor);
  let left = total - floors.reduce((a, b) => a + b, 0);
  const order = parts.map((p, i) => [p - Math.floor(p), i] as const).sort((a, b) => b[0] - a[0]);
  for (const [, i] of order) {
    if (left <= 0) break;
    floors[i] += 1;
    left -= 1;
  }
  return floors;
}

// ---- one country ---------------------------------------------------------------
function scoreCountry(
  iso3: string,
  rows: EventRow[],
  history: Map<string, Map<string, { weight: number; stories: number }>>, // day → channel → totals
  now: number,
): CountryScore {
  const stories = storiesOf(rows);
  const ageH = (s: Story) => (now - s.ts) / 3600000;
  const w = (s: Story) => (s.severity / 3) * s.reliability;

  // Denominator for shares: every story, any channel, by reliability and recency.
  const denom = Math.max(
    SUSTAINED_FLOOR,
    stories.reduce((a, s) => a + s.reliability * decay(ageH(s), HALF_LIFE_SUSTAINED), 0),
  );
  const days = [...history.keys()].sort();
  const historyDays = days.length;
  const dailyOf = (pick: (d: Map<string, { weight: number; stories: number }>) => number) => {
    if (historyDays < MIN_HISTORY_DAYS) return null;
    // Every day from the first one with data counts, quiet days as 0.
    const first = Date.parse(days[0]);
    const vals: number[] = [];
    const todayStart = Date.parse(new Date(now).toISOString().slice(0, 10));
    for (let t = first; t < todayStart; t += 86400000) {
      const d = history.get(new Date(t).toISOString().slice(0, 10));
      vals.push(d ? pick(d) : 0);
    }
    return median(vals.slice(-28));
  };

  const evidenceFor = (ch: Channel) =>
    stories
      .filter((s) => s.channel === ch && s.severity > 0)
      .sort((a, b) => w(b) * decay(ageH(b), HALF_LIFE_SUSTAINED) - w(a) * decay(ageH(a), HALF_LIFE_SUSTAINED))
      .slice(0, 4)
      .map((s) => ({ title: s.top.title, url: s.top.url, source: s.top.source, ts: s.ts, severity: s.severity, rule: s.top.rule }));

  const channels: ChannelResult[] = [];
  const noCoverage = stories.length === 0;

  for (const ch of ['conflict', 'hazard', 'unrest'] as const) {
    const inCh = stories.filter((s) => s.channel === ch);
    const sustainedShare = inCh.reduce((a, s) => a + w(s) * decay(ageH(s), HALF_LIFE_SUSTAINED), 0) / denom;
    const sustained = 100 * (1 - Math.exp(-sustainedShare / SUSTAINED_SCALE));
    const today = inCh.filter((s) => ageH(s) < 24).reduce((a, s) => a + w(s) * decay(ageH(s), HALF_LIFE_RECENT), 0);
    const med = dailyOf((d) => d.get(ch)?.weight ?? 0);
    const escalation = med == null ? null : escalationReading(today, med);

    let value = Math.max(sustained, escalation ?? 0);
    let reading: ChannelResult['reading'] =
      value === 0 ? 'quiet' : escalation != null && escalation >= sustained ? 'escalation' : 'sustained';
    let detail =
      `${inCh.length} stor${inCh.length === 1 ? 'y' : 'ies'} in 7 days, ${Math.round(sustainedShare * 100)}% of weighted coverage` +
      (med == null ? '; no history yet for an escalation reading' : `; last 24 h ${today.toFixed(1)} vs usual ${med.toFixed(1)}`);

    if (ch === 'hazard') {
      const alert = activeAlert(iso3);
      if (alert) {
        const official = GDACS_READING[alert.level];
        detail += `; GDACS ${alert.level} alert: ${alert.type} ${alert.name}`.trimEnd();
        if (official > value) {
          value = official;
          reading = 'official alert';
        }
      }
    }
    const unknown = noCoverage && !(ch === 'hazard' && activeAlert(iso3));
    channels.push({
      key: ch,
      value: unknown ? null : Math.round(value * 10) / 10,
      points: 0,
      reading: unknown ? 'unknown' : reading,
      detail: unknown ? 'No coverage collected for this country yet' : detail,
      evidence: unknown ? [] : evidenceFor(ch),
    });
  }

  // News: a surge of attention, any topic, against the country's usual volume.
  {
    const today = stories.filter((s) => ageH(s) < 24).reduce((a, s) => a + s.reliability, 0);
    const med = dailyOf((d) => [...d.values()].reduce((a, v) => a + v.stories, 0));
    const value = med == null || noCoverage ? null : escalationReading(today, med);
    channels.push({
      key: 'news',
      value: value == null ? null : Math.round(value * 10) / 10,
      points: 0,
      reading: value == null ? 'unknown' : value > 0 ? 'escalation' : 'quiet',
      detail:
        value == null
          ? `Needs ${MIN_HISTORY_DAYS} days of history (has ${historyDays})`
          : `${today.toFixed(1)} weighted stories in 24 h vs usual ${med!.toFixed(1)}`,
      evidence: [],
    });
  }

  // Combine: unknown channels drop out and the live weights are re-spread.
  const known = channels.filter((c) => c.value != null);
  const knownWeight = known.reduce((a, c) => a + LIVE_WEIGHTS[c.key], 0);
  const base = baselineFor(iso3);
  const weighted = known.map((c) => (LIVE_WEIGHTS[c.key] * c.value!) / (knownWeight || 1));
  const mean = weighted.reduce((a, b) => a + b, 0);
  const strongest = Math.max(0, ...known.map((c) => c.value!));
  const live = Math.max(mean, DOMINANT * strongest);
  // Live points shared in proportion to each channel's weighted value.
  const raw = [
    B_WEIGHT * base.value,
    ...channels.map((c) => {
      if (c.value == null || knownWeight === 0 || mean === 0) return 0;
      return (L_WEIGHT * live * ((LIVE_WEIGHTS[c.key] * c.value) / (knownWeight || 1))) / mean;
    }),
  ];
  // With no live data at all, the live half is unknown rather than calm: the
  // score is the baseline share alone, channels show as unknown and
  // confidence says so.
  const [bPoints, ...chPoints] = apportion(knownWeight === 0 ? [B_WEIGHT * base.value] : raw);
  channels.forEach((c, i) => (c.points = knownWeight === 0 ? 0 : chPoints[i]));
  const score = Math.max(0, Math.min(100, bPoints + channels.reduce((a, c) => a + c.points, 0)));

  // Confidence: history, independent source types, freshness, known channels.
  const types = new Set(stories.flatMap((s) => [...s.sourceTypes]));
  const swept = lastSweptFor(iso3);
  const fresh = swept == null ? 0 : now - swept < 3 * 3600000 ? 1 : now - swept < 12 * 3600000 ? 0.5 : 0;
  const notes: string[] = [];
  if (historyDays < 14) notes.push(`${historyDays} of 14 days of history`);
  if (types.size < 2) notes.push(types.size ? `one source type (${[...types][0]})` : 'no sources yet');
  if (fresh < 1) notes.push(swept == null ? 'news not fetched yet' : 'news more than 3 h old');
  if (known.length < channels.length) notes.push(`${channels.length - known.length} channel(s) unknown`);
  if (base.estimated) notes.push('baseline estimated (no World Bank figure)');
  const conf = Math.round(
    100 * (0.35 * Math.min(1, historyDays / 14) + 0.25 * Math.min(1, types.size / 2) + 0.25 * fresh + 0.15 * (known.length / channels.length)),
  );

  const shares = Object.fromEntries(
    (['conflict', 'unrest', 'hazard', 'deescalation', 'info'] as Channel[]).map((ch) => [
      ch,
      stories.length ? Math.round((100 * stories.filter((s) => s.channel === ch).length) / stories.length) : 0,
    ]),
  ) as Record<Channel, number>;

  return {
    iso3,
    score,
    level: bandFor(score),
    shares,
    breakdown: {
      methodVersion: METHOD_VERSION,
      asOf: now,
      baseline: {
        value: Math.round(base.value),
        points: bPoints,
        source: base.estimated ? 'World Bank PV.EST unavailable — global median' : `World Bank political stability ${base.year} (${base.pv.toFixed(2)})`,
        estimated: base.estimated,
      },
      channels,
      confidence: { value: conf, label: conf >= 70 ? 'High' : conf >= 45 ? 'Medium' : 'Low', notes },
      historyDays,
      stories7d: stories.length,
    },
  };
}

// ---- all countries ---------------------------------------------------------------
export async function runScoring(reason: string): Promise<void> {
  if (running) return;
  running = true;
  const started = Date.now();
  try {
    const now = Date.now();
    const recent = await events().since(now - 7 * 86400000);
    const todayStart = Date.parse(new Date(now).toISOString().slice(0, 10));
    const daily: DailyRow[] = await events().daily(todayStart - 29 * 86400000, todayStart);
    const rowsBy = new Map<string, EventRow[]>();
    for (const r of recent) (rowsBy.get(r.iso3) ?? rowsBy.set(r.iso3, []).get(r.iso3)!).push(r);
    const histBy = new Map<string, Map<string, Map<string, { weight: number; stories: number }>>>();
    for (const d of daily) {
      const h = histBy.get(d.iso3) ?? histBy.set(d.iso3, new Map()).get(d.iso3)!;
      const day = h.get(d.day) ?? h.set(d.day, new Map()).get(d.day)!;
      day.set(d.channel, { weight: d.weight, stories: d.stories });
    }
    const out: CountryScore[] = [];
    for (const c of TRACKED) {
      const s = scoreCountry(c.iso3, rowsBy.get(c.iso3) ?? [], histBy.get(c.iso3) ?? new Map(), now);
      latest.set(c.iso3, s);
      out.push(s);
      applyHook?.(s);
    }
    lastRun = now;
    lastDurationMs = Date.now() - started;
    await saveSnapshot(out);
    console.log(`[score] ${METHOD_VERSION} · ${out.length} countries · ${recent.length} events · ${lastDurationMs} ms (${reason})`);
  } catch (err) {
    console.error('[score] run failed', (err as Error).message);
  } finally {
    running = false;
  }
}

// ---- snapshots -----------------------------------------------------------------
// Postgres: every run kept 14 days (history for trends and backtests).
// Always: the latest run in the KV store, restored at boot so scores show at once.
const LATEST_KEY = 'scores:latest:v1';
let snapshotPool: pg.Pool | null = null;
let snapshotKind: 'postgres' | 'kv-only' = 'kv-only';

async function initSnapshots(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) return;
  try {
    const ssl = process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : undefined;
    snapshotPool = new pg.Pool({ connectionString: url, ssl, max: 2 });
    snapshotPool.on('error', (err) => console.error('[score] idle client error', err.message));
    await snapshotPool.query(`
      CREATE TABLE IF NOT EXISTS score_snapshots (
        ts             TIMESTAMPTZ NOT NULL,
        iso3           TEXT NOT NULL,
        score          SMALLINT NOT NULL,
        level          TEXT NOT NULL,
        method_version TEXT NOT NULL,
        confidence     SMALLINT NOT NULL,
        breakdown      JSONB NOT NULL,
        PRIMARY KEY (iso3, ts)
      );
      CREATE INDEX IF NOT EXISTS score_snapshots_ts ON score_snapshots (ts);
    `);
    snapshotKind = 'postgres';
  } catch (err) {
    console.error('[score] snapshot table unavailable:', (err as Error).message);
    snapshotPool = null;
  }
}

async function saveSnapshot(scores: CountryScore[]): Promise<void> {
  await kvSet(LATEST_KEY, { savedAt: Date.now(), scores });
  if (!snapshotPool) return;
  try {
    const ts = new Date();
    const vals: unknown[] = [];
    const ph = scores.map((s, i) => {
      vals.push(ts, s.iso3, s.score, s.level, METHOD_VERSION, s.breakdown.confidence.value, JSON.stringify({ ...s.breakdown, channels: s.breakdown.channels.map((c) => ({ ...c, evidence: c.evidence.map((e) => e.url ?? e.title) })) }));
      const b = i * 7;
      return `($${b + 1},$${b + 2},$${b + 3},$${b + 4},$${b + 5},$${b + 6},$${b + 7})`;
    });
    await snapshotPool.query(
      `INSERT INTO score_snapshots (ts, iso3, score, level, method_version, confidence, breakdown) VALUES ${ph.join(',')} ON CONFLICT DO NOTHING`,
      vals,
    );
    await snapshotPool.query(`DELETE FROM score_snapshots WHERE ts < now() - interval '14 days'`);
  } catch (err) {
    console.error('[score] snapshot save failed', (err as Error).message);
  }
}

/** Load the last run's scores (call at boot, before serving). */
export async function restoreScores(): Promise<void> {
  const snap = await kvGet<{ savedAt: number; scores: CountryScore[] }>(LATEST_KEY);
  if (!snap?.value?.scores?.length) return;
  for (const s of snap.value.scores) {
    if (!BY_ISO3[s.iso3] || s.breakdown?.methodVersion !== METHOD_VERSION) continue;
    latest.set(s.iso3, s);
    applyHook?.(s);
  }
  lastRun = snap.value.savedAt;
  console.log(`[score] restored ${latest.size} scores from ${new Date(snap.value.savedAt).toISOString()}`);
}

/** Recent snapshot history for one country (Postgres only). */
export async function scoreHistory(iso3: string, hours = 48): Promise<{ ts: number; score: number }[]> {
  if (!snapshotPool) return [];
  const res = await snapshotPool.query(
    `SELECT ts, score FROM score_snapshots WHERE iso3 = $1 AND ts >= now() - ($2 || ' hours')::interval ORDER BY ts`,
    [iso3, String(hours)],
  );
  return res.rows.map((r) => ({ ts: new Date(r.ts).getTime(), score: Number(r.score) }));
}

export async function startScoring(): Promise<void> {
  await initSnapshots();
  let debounce: ReturnType<typeof setTimeout> | null = null;
  // Extracted facts re-classify stories: re-score soon after a burst settles,
  // but not more often than every 2 minutes.
  onEventsChanged(() => {
    if (debounce) return;
    const wait = Math.max(30000, 120000 - (Date.now() - (lastRun ?? 0)));
    debounce = setTimeout(() => {
      debounce = null;
      void runScoring('facts extracted');
    }, wait);
  });
  setTimeout(() => void runScoring('boot'), 20000);
  setInterval(() => void runScoring('schedule'), EVERY_MS);
  setInterval(() => void events().prune().catch(() => {}), 6 * 3600000);
}
