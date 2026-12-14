// De-duplication (threat score design, phase 1): headlines about the same story
// share a cluster id, so one wire story syndicated 40 times — or 38 outlets
// covering one factory blast — counts once when scoring.
//
// Title similarity: Jaccard overlap of content-word sets, against clusters
// seen in the last 72 hours. Small enough (a few thousand stories a day) for an
// inverted index in memory; rebuilt from the events table at boot.
import { createHash } from 'node:crypto';

const STOP = new Set(
  (
    'the a an of in on at to for from by with and or but as is are was were be been has have had it its this that ' +
    'these those after before over under into amid says said say new news live update updates latest report reports ' +
    'via about than more most less what who why how when where will would could may might can just not no yes his her ' +
    'their they them he she we you our your us out up down off all any some one two three first last year years day ' +
    'days week weeks month months today tonight people'
  ).split(' '),
);

const WINDOW_MS = 72 * 3600 * 1000;
const THRESHOLD = 0.45;
const MIN_SHARED = 3;

export function tokens(title: string): Set<string> {
  const out = new Set<string>();
  for (const w of title
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9 ]/g, ' ')
    .split(/\s+/)) {
    if (w.length < 3 || STOP.has(w)) continue;
    // Light stemming so "blast"/"blasts", "kill"/"killed" match.
    out.add(w.replace(/(ings?|ed|es|s)$/, '').slice(0, 12));
  }
  return out;
}

// Titles with no Latin tokens (Arabic, Cyrillic, CJK…) would all hash the empty
// string and collide, so they hash their Unicode-normalised text instead.
const unicodeKey = (title: string) =>
  title.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export const textHash = (title: string) => {
  const toks = [...tokens(title)].sort().join(' ');
  return createHash('sha1').update(toks || `u:${unicodeKey(title)}`).digest('hex').slice(0, 16);
};

interface Cluster {
  id: string;
  toks: Set<string>;
  lastSeen: number;
}

const clusters = new Map<string, Cluster>();
const index = new Map<string, Set<string>>(); // token -> cluster ids

function prune(now: number): void {
  for (const [id, c] of clusters) {
    if (now - c.lastSeen <= WINDOW_MS) continue;
    clusters.delete(id);
    for (const t of c.toks) {
      const ids = index.get(t);
      if (!ids) continue;
      ids.delete(id);
      if (!ids.size) index.delete(t);
    }
  }
}

let ops = 0;

/** Cluster id for a headline; joins the most similar recent cluster or starts one. */
export function clusterFor(title: string, ts: number, now = Date.now()): string {
  if (++ops % 500 === 0) prune(now);
  const toks = tokens(title);
  if (toks.size === 0) return textHash(title);

  const shared = new Map<string, number>();
  for (const t of toks) for (const id of index.get(t) ?? []) shared.set(id, (shared.get(id) ?? 0) + 1);
  let best: { id: string; score: number } | null = null;
  for (const [id, n] of shared) {
    if (n < Math.min(MIN_SHARED, toks.size)) continue;
    const c = clusters.get(id);
    if (!c) continue;
    const jac = n / (toks.size + c.toks.size - n);
    if (jac >= THRESHOLD && (!best || jac > best.score)) best = { id, score: jac };
  }
  if (best) {
    const c = clusters.get(best.id)!;
    c.lastSeen = Math.max(c.lastSeen, ts);
    return c.id;
  }
  const id = `c${textHash(title)}`;
  if (!clusters.has(id)) {
    clusters.set(id, { id, toks, lastSeen: ts });
    for (const t of toks) {
      if (!index.has(t)) index.set(t, new Set());
      index.get(t)!.add(id);
    }
  }
  return id;
}

/** Seed the in-memory index with stored stories (at boot). */
export function seedCluster(id: string, title: string, ts: number): void {
  const c = clusters.get(id);
  if (c) {
    c.lastSeen = Math.max(c.lastSeen, ts);
    return;
  }
  const toks = tokens(title);
  clusters.set(id, { id, toks, lastSeen: ts });
  for (const t of toks) {
    if (!index.has(t)) index.set(t, new Set());
    index.get(t)!.add(id);
  }
}
