// Background sweep over every tracked country: pulls recent headlines from
// Google News into the events table (scoring/pipeline.ts) and keeps each
// country's pulse. Scores come from the scorer (scoring/scorer.ts, every 15
// minutes); a keyword score stands in for a country until its first run.
// Rolls the scores up into a single World Tension reading. Hotspots first.
import { fetchNews, isJunkHeadline } from '../providers/googleNews';
import { BY_ISO3, TRACKED, newsQueryFor, type CountryMeta } from './countryIndex';
import { scoreThreat, toHeadlines, type Headline, type Threat } from './threat';
import { getGovernment } from './sources';
import { placeOf } from './place';
import { actorsOf } from '../scoring/attribution';
import { idle, onWake, whileActive } from '../activity';
import { withDeadline } from '../lib/deadline';
import { kvGet, kvSet } from './persist';
import { ingestItems } from '../scoring/pipeline';
import { BANDS, bindScores, scoreFor, type CountryScore } from '../scoring/scorer';

// Requests are paced globally by the Google News limiter (providers/googleNews.ts);
// this only sets how many countries are in flight at once.
const SWEEP_CONCURRENCY = 4;
const SWEEP_EVERY_MS = 45 * 60 * 1000;
const SWEEP_COUNTRY_MS = 3 * 60 * 1000; // one stuck country must not stop the sweep
const WINDOW_DAYS = 3;
const KEEP_HEADLINES = 40; // kept on the pulse for the feed and briefs
const MIN_HEADLINE_WORDS = 4; // "Sudan", "Benin news" are not headlines

/**
 * True when a search hit belongs on this country's news tab. The Google News
 * search for a name also returns other places that contain it ("Sudan" finds
 * South Sudan, "Benin" finds Benin City in Nigeria), stories that name it only
 * in passing, and bare-name stubs: a headline about other countries, or under four
 * words, is left out; one where this country is the attacker stays. Only the displayed list is filtered; ingest still gets every item.
 */
export function headlineForCountry(title: string, iso3: string): boolean {
  if (title.trim().split(/\s+/).length < MIN_HEADLINE_WORDS) return false;
  const { countries, mentioned, passing } = placeOf(title);
  if (!countries.length && !mentioned.length) return true;
  if (countries.includes(iso3) || actorsOf(title).includes(iso3)) return true;
  return mentioned.includes(iso3) && !passing?.includes(iso3);
}

// Swept first so the first minute already shows the world's flashpoints.
const HOTSPOTS = [
  'UKR', 'RUS', 'ISR', 'PSE', 'YEM', 'SDN', 'SYR', 'IRN', 'LBN', 'IRQ', 'MMR', 'COD', 'SOM',
  'NER', 'MLI', 'BFA', 'AFG', 'PAK', 'HTI', 'ETH', 'NGA', 'LBY', 'VEN', 'TWN', 'CHN', 'PRK',
  'USA', 'IND', 'SSD', 'CAF', 'TCD', 'MOZ', 'CMR', 'KOR', 'JPN', 'SAU', 'TUR', 'EGY',
];

// Great powers and nuclear states move the world reading more than others.
const POWER: Record<string, number> = {
  USA: 1.6, CHN: 1.6, RUS: 1.6,
  IND: 1.3, PAK: 1.3, ISR: 1.3, IRN: 1.3, PRK: 1.3, GBR: 1.2, FRA: 1.2, TWN: 1.2,
};
const GREAT_POWERS = ['USA', 'CHN', 'RUS'];

export interface CountryPulse {
  iso3: string;
  threat: Threat;
  headlines: Headline[];
  updatedAt: number;
}

export interface TensionDriver {
  iso3: string;
  name: string;
  score: number;
  weight: number;
}

export interface WorldTension {
  score: number;
  level: 1 | 2 | 3 | 4 | 5;
  label: 'Low' | 'Guarded' | 'Elevated' | 'High' | 'Critical';
  components: {
    key: string;
    label: string;
    value: number;
    detail: string;
    drivers: TensionDriver[];
  }[];
  hotspots: number;
  coverage: { swept: number; total: number };
  updatedAt: number | null;
}

const pulses = new Map<string, CountryPulse>();
let sweeping = false;
let lastFull: number | null = null;

// Fired once per sweep when every HOTSPOTS country has been swept.
const hotspotListeners: (() => void)[] = [];
export function onHotspotPass(fn: () => void): void {
  hotspotListeners.push(fn);
}

export function pulseFor(iso3: string): CountryPulse | undefined {
  return pulses.get(iso3);
}

/** The scorer's result in the Threat shape the API and UI use. */
function toThreat(s: CountryScore): Threat {
  return {
    score: s.score,
    level: s.level,
    // Story shares per channel, mapped onto the feed's category names.
    split: { conflict: s.shares.conflict, terror: 0, unrest: s.shares.unrest, crisis: s.shares.hazard, escalation: 0 },
    flagged: s.breakdown.channels.reduce((a, c) => a + c.evidence.length, 0),
    total: s.breakdown.stories7d,
    method: 'v1',
    breakdown: s.breakdown,
  };
}

bindScores(
  (s) => {
    const p = pulses.get(s.iso3);
    if (p) p.threat = toThreat(s);
    else pulses.set(s.iso3, { iso3: s.iso3, threat: toThreat(s), headlines: [], updatedAt: 0 });
    schedulePersist();
  },
  (iso3) => pulses.get(iso3)?.updatedAt || null,
);

async function sweepCountry(c: CountryMeta): Promise<CountryPulse | null> {
  const started = Date.now();
  const raw = await fetchNews(newsQueryFor(c), WINDOW_DAYS);
  if (raw.length === 0) return null;
  // Betting, esports, squad lists, cruise/food filler never reach the country
  // feed (the events table below still gets every item, as before).
  const headlines = toHeadlines(
    raw.filter((a) => !isJunkHeadline(a.title, a.source) && headlineForCountry(a.title, c.iso3)),
  ).slice(0, KEEP_HEADLINES);
  try {
    await ingestItems(
      raw.map((a) => ({ title: a.title, url: a.url, source: a.source, publishedMs: a.publishedMs })),
      'gnews',
      c.iso3,
    );
  } catch (err) {
    console.error(`[sweep] ${c.iso3} event ingest failed`, (err as Error).message);
  }
  // A run given up as too slow must not overwrite a newer one.
  const newer = pulses.get(c.iso3);
  if (newer && newer.updatedAt > started) return newer;
  const scored = scoreFor(c.iso3);
  const pulse: CountryPulse = {
    iso3: c.iso3,
    threat: scored ? toThreat(scored) : scoreThreat(headlines),
    headlines,
    updatedAt: Date.now(),
  };
  pulses.set(c.iso3, pulse);
  return pulse;
}

/** Fetch one country now (on-demand, e.g. a user opened it before the sweep reached it). */
export async function ensurePulse(iso3: string, maxAgeMs = 60 * 60 * 1000): Promise<CountryPulse | undefined> {
  const have = pulses.get(iso3);
  if (have && Date.now() - have.updatedAt < maxAgeMs) return have;
  const c = BY_ISO3[iso3];
  if (!c) return have;
  // One fetch per country at a time, shared by everyone asking for it.
  let run = onDemand.get(iso3);
  if (!run) {
    run = withDeadline(sweepCountry(c), SWEEP_COUNTRY_MS, iso3)
      .catch(() => null)
      .finally(() => onDemand.delete(iso3));
    onDemand.set(iso3, run);
  }
  // A visitor waits briefly, less when there is an older reading to show; the
  // fetch carries on in the background for the next request.
  return (await withDeadline(run, have?.updatedAt ? 2500 : 8000, iso3).catch(() => null)) ?? have;
}
const onDemand = new Map<string, Promise<CountryPulse | null>>();

function sweepOrder(): CountryMeta[] {
  const hot = HOTSPOTS.map((i) => BY_ISO3[i]).filter(Boolean);
  const hotSet = new Set(HOTSPOTS);
  // After the first pass, revisit the highest-threat countries first.
  const rest = TRACKED.filter((c) => !hotSet.has(c.iso3)).sort(
    (a, b) => (pulses.get(b.iso3)?.threat.score ?? 0) - (pulses.get(a.iso3)?.threat.score ?? 0),
  );
  return [...hot, ...rest];
}

async function sweep(): Promise<void> {
  if (sweeping) return;
  sweeping = true;
  const started = Date.now();
  let ok = 0;
  const queue = sweepOrder();
  const hotLeft = new Set(HOTSPOTS.filter((i) => BY_ISO3[i]));
  let hotFired = false;
  try {
    const worker = async () => {
      for (let c = queue.shift(); c; c = queue.shift()) {
        if (idle()) return; // nobody watching: stop so Railway can sleep the app
        try {
          if (await withDeadline(sweepCountry(c), SWEEP_COUNTRY_MS, c.iso3)) ok += 1;
        } catch (err) {
          console.error(`[sweep] ${c.iso3} failed`, err);
        }
        hotLeft.delete(c.iso3);
        if (!hotFired && hotLeft.size === 0) {
          hotFired = true;
          console.log(`[sweep] hotspot pass done in ${Math.round((Date.now() - started) / 1000)}s`);
          schedulePersist();
          for (const fn of hotspotListeners) {
            try {
              fn();
            } catch (err) {
              console.error('[sweep] hotspot listener failed', err);
            }
          }
        }
      }
    };
    await Promise.all(Array.from({ length: SWEEP_CONCURRENCY }, worker));
    lastFull = Date.now();
    schedulePersist();
    console.log(
      `[sweep] complete · ${ok}/${TRACKED.length} countries · ${Math.round((Date.now() - started) / 1000)}s · tension ${worldTension().score}`,
    );
  } finally {
    sweeping = false;
  }
}

// ---- persistence: restore the last threat map at boot ------------------------
const PULSES_KEY = 'snapshot:pulses:v1';
let persistTimer: ReturnType<typeof setTimeout> | null = null;

function schedulePersist(): void {
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    kvSet(PULSES_KEY, { savedAt: Date.now(), lastFull, pulses: [...pulses.values()] }).catch(() => {});
  }, 10000);
}

/** Load the last saved threat sweep into memory (call once at boot, before serving). */
export async function restorePulses(): Promise<void> {
  const snap = await kvGet<{ savedAt: number; lastFull: number | null; pulses: CountryPulse[] }>(PULSES_KEY);
  if (!snap?.value?.pulses?.length) return;
  for (const p of snap.value.pulses) {
    if (!BY_ISO3[p.iso3] || pulses.has(p.iso3)) continue;
    // Scores are restored separately (restoreScores); until then, provisional.
    // Saved headlines carry the categories of the classifier that saved them:
    // re-run today's rules (and junk filter) so old mislabels don't come back.
    const saved = new Map((p.headlines ?? []).map((h) => [h.url || h.title, h]));
    p.headlines = toHeadlines(
      (p.headlines ?? []).filter((h) => !isJunkHeadline(h.title, h.source) && headlineForCountry(h.title, p.iso3)),
    ).map((h) => {
      const old = saved.get(h.url || h.title);
      // Keep categories set by something other than the keyword rules.
      return old?.kw && old.kw.join() !== old.categories.join() ? { ...h, categories: old.categories } : h;
    });
    if (p.threat?.method !== 'v1') p.threat = scoreThreat(p.headlines, p.updatedAt);
    pulses.set(p.iso3, p);
  }
  lastFull = snap.value.lastFull ?? null;
  console.log(`[sweep] restored ${snap.value.pulses.length} countries from ${new Date(snap.value.savedAt).toISOString()}`);
}

export function startSweep(): void {
  warmGovernments().catch(() => {});
  sweep().catch((err) => console.error('[sweep] failed', err));
  const run = () => sweep().catch((err) => console.error('[sweep] failed', err));
  whileActive(run, SWEEP_EVERY_MS);
  onWake(run);
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0);

export function worldTension(): WorldTension {
  // Only tracked countries: restored snapshots can hold pulses for others.
  const tracked = new Set(TRACKED.map((c) => c.iso3));
  const all = [...pulses.values()].filter((p) => tracked.has(p.iso3));
  const ranked = all
    .map((p) => ({
      iso3: p.iso3,
      name: BY_ISO3[p.iso3]?.name ?? p.iso3,
      score: p.threat.score,
      weight: POWER[p.iso3] ?? 1,
    }))
    .sort((a, b) => b.score * b.weight - a.score * a.weight);

  const top10 = ranked.slice(0, 10);
  const conflictLoad = top10.length
    ? top10.reduce((s, d) => s + d.score * d.weight, 0) / top10.reduce((s, d) => s + d.weight, 0)
    : 0;
  const gp = ranked.filter((d) => GREAT_POWERS.includes(d.iso3));
  const gpFriction = avg(gp.map((d) => d.score));
  // A hotspot is a country in the High or Severe band (threat-v2 bands).
  const isHotspot = (d: { score: number }) => d.score >= BANDS.High;
  const hotspots = ranked.filter(isHotspot).length;
  const breadth = Math.min(100, (hotspots / Math.max(ranked.length, 1)) * 400);

  const score = ranked.length
    ? Math.round(0.6 * conflictLoad + 0.25 * gpFriction + 0.15 * breadth)
    : 0;
  // Same cut points as the country bands, so "High" means the same everywhere.
  const level: WorldTension['level'] =
    score >= BANDS.Severe ? 5 : score >= BANDS.High ? 4 : score >= BANDS.Elevated ? 3 : score >= BANDS.Guarded ? 2 : 1;
  const label = (['Low', 'Guarded', 'Elevated', 'High', 'Critical'] as const)[level - 1];

  return {
    score,
    level,
    label,
    components: [
      {
        key: 'conflict',
        label: 'Conflict load',
        value: Math.round(conflictLoad),
        detail: 'Top 10 hotspots by threat score, weighted by the military weight of the states involved.',
        drivers: top10,
      },
      {
        key: 'powers',
        label: 'Great-power friction',
        value: Math.round(gpFriction),
        detail: 'Threat readings for the United States, China and Russia.',
        drivers: gp,
      },
      {
        key: 'breadth',
        label: 'Breadth of instability',
        value: Math.round(breadth),
        detail: `${hotspots} countries at High or Severe threat right now.`,
        drivers: ranked.filter(isHotspot).slice(0, 12),
      },
    ],
    hotspots,
    // Swept = tracked countries actually fetched (score-only pulses have updatedAt 0).
    coverage: { swept: all.filter((p) => p.updatedAt > 0).length, total: TRACKED.length },
    updatedAt: lastFull ?? (all.length ? Math.max(...all.map((p) => p.updatedAt)) : null),
  };
}

/** Compact per-country threat map for tinting the globe. */
export function threatMap(): Record<string, { score: number; level: string }> {
  const out: Record<string, { score: number; level: string }> = {};
  for (const [iso3, p] of pulses) out[iso3] = { score: p.threat.score, level: p.threat.level };
  return out;
}

/** Most recent flagged headlines across the world (for the hotspot feed). */
export function latestFlagged(limit = 30): (Headline & { iso3: string })[] {
  const out: (Headline & { iso3: string })[] = [];
  for (const p of pulses.values()) {
    for (const h of p.headlines) if (h.categories.length) out.push({ ...h, iso3: p.iso3 });
  }
  const seen = new Set<string>();
  return out
    .sort((a, b) => b.publishedMs - a.publishedMs)
    .filter((h) => {
      const k = h.title.toLowerCase().slice(0, 70);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .slice(0, limit);
}

/** Pre-fetch Wikidata government profiles (cached 12h) so country panels open instantly. */
async function warmGovernments(): Promise<void> {
  await new Promise((r) => setTimeout(r, 20000));
  for (const c of sweepOrder()) {
    if (idle()) return;
    try {
      await getGovernment(c.iso3, true);
    } catch {
      /* best effort */
    }
    await new Promise((r) => setTimeout(r, 2500));
  }
  console.log('[sweep] government profiles warmed');
}
