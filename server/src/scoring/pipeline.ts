// Ingest → normalise → de-duplicate → attribute → classify → events table
// (threat score design, phase 1). Sources call ingestItems(); extracted facts
// arrive later and re-classify the whole story by the same rules.
import { attribute } from './attribution';
import { clusterFor, seedCluster, textHash } from './cluster';
import { eventId, events, type EventRow, type SourceType } from './events';
import { enqueueExtract, markExtracted, onExtracted, type Extracted } from './extract';
import { classifyFacts, classifyText, type Facts } from './rules';

export interface RawItem {
  title: string;
  url?: string | null;
  source: string;
  publishedMs: number;
}

/** How much a source's events count (design table; Google News below publishers). */
export const RELIABILITY: Record<SourceType, number> = { publisher: 1, gnews: 0.6, gdacs: 1 };

// Facts already extracted for a story, so later headlines in it inherit them.
const factsByCluster = new Map<string, { facts: Facts; eventKey: string | null }>();
let afterExtract: (() => void) | null = null;

/** Called (debounced by the scorer) when extraction changed stored events. */
export function onEventsChanged(fn: () => void): void {
  afterExtract = fn;
}

const stats = { items: 0, stored: 0, lastIngest: null as number | null };
export function pipelineStatus() {
  return { ...stats, storiesWithFacts: factsByCluster.size };
}

export async function ingestItems(items: RawItem[], sourceType: SourceType, feedIso3?: string): Promise<number> {
  const rows: EventRow[] = [];
  const now = Date.now();
  for (const it of items) {
    const title = it.title?.trim();
    if (!title) continue;
    const ts = Number.isFinite(it.publishedMs) && it.publishedMs > 0 ? Math.min(it.publishedMs, now) : now;
    const clusterId = clusterFor(title, ts, now);
    const known = factsByCluster.get(clusterId);
    const byRule = classifyText(title);
    const cls = known ? classifyFacts(known.facts, title) : byRule;
    let countries = known?.facts.where.length ? known.facts.where : attribute(title, feedIso3);
    if (!countries.length) continue;
    countries = [...new Set(countries)];
    for (const iso3 of countries) {
      rows.push({
        id: eventId(sourceType, it.url || title, iso3),
        ts,
        seen: now,
        iso3,
        source: it.source,
        sourceType,
        reliability: RELIABILITY[sourceType],
        channel: cls.channel,
        severity: cls.severity,
        clusterId,
        eventKey: known?.eventKey ?? null,
        title,
        url: it.url ?? null,
        textHash: textHash(title),
        rule: cls.rule,
        facts: known?.facts ?? null,
      });
    }
    // Only stories the rules flag (or flag-then-discount) go to extraction.
    if (!known && (byRule.channel !== 'info' || byRule.rule !== 'info')) {
      enqueueExtract({ clusterId, title, source: it.source, countries });
    }
  }
  stats.items += items.length;
  stats.lastIngest = now;
  const added = await events().insert(rows);
  stats.stored += added;
  return added;
}

/** Apply extracted facts to every stored event of the story. */
async function applyFacts(clusterId: string, x: Extracted): Promise<void> {
  factsByCluster.set(clusterId, { facts: x.facts, eventKey: x.eventKey });
  const rows = await events().byCluster(clusterId);
  if (!rows.length) return;
  // The headline keeps the keyword safeguards and tolls in play (rules.classifyFacts).
  const cls = classifyFacts(x.facts, rows[0].title);
  const where = new Set(x.facts.where);
  await events().updateFacts(clusterId, { channel: cls.channel, severity: cls.severity, rule: cls.rule, facts: x.facts, eventKey: x.eventKey });
  if (where.size) {
    const present = new Set(rows.map((r) => r.iso3));
    const extra: EventRow[] = [];
    for (const iso3 of where) {
      if (present.has(iso3)) continue;
      const r = rows[0];
      extra.push({ ...r, id: eventId(r.sourceType, r.url || r.title, iso3), iso3, channel: cls.channel, severity: cls.severity, rule: cls.rule, facts: x.facts, eventKey: x.eventKey });
    }
    await events().insert(extra);
    // Rows for countries the facts say it isn't about count as information only.
    const elsewhere = rows.filter((r) => !where.has(r.iso3)).map((r) => r.id);
    await events().setClass(elsewhere, 'info', 0, 'facts-elsewhere');
  }
  afterExtract?.();
}

onExtracted(applyFacts);

/** At boot: rebuild de-duplication and known facts from the last 72 hours. */
export async function seedPipeline(): Promise<void> {
  const recent = await events().recentClusters(Date.now() - 72 * 3600 * 1000);
  const withFacts: string[] = [];
  for (const c of recent) {
    seedCluster(c.clusterId, c.title, c.ts);
    if (c.facts) {
      factsByCluster.set(c.clusterId, { facts: c.facts, eventKey: c.eventKey });
      withFacts.push(c.clusterId);
    }
  }
  markExtracted(withFacts);
  console.log(`[events] seeded ${recent.length} recent stories (${withFacts.length} with extracted facts)`);
}
