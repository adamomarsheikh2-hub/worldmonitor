// Background sweep over every tracked country: pulls recent headlines from
// Google News, scores a neutral threat level per country, and rolls the
// results up into a single World Tension reading. Publishes incrementally so
// the globe fills in as the sweep progresses; hotspots are swept first.
import { fetchNews } from '../providers/googleNews';
import { BY_ISO3, TRACKED, newsQueryFor, type CountryMeta } from './countryIndex';
import { scoreThreat, toHeadlines, type Headline, type Threat } from './threat';
import { getGovernment } from './sources';
import { idle, onWake, whileActive } from '../activity';

const GAP_MS = 1400;
const SWEEP_EVERY_MS = 45 * 60 * 1000;
const WINDOW_DAYS = 3;
const KEEP_HEADLINES = 30;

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

export function pulseFor(iso3: string): CountryPulse | undefined {
  return pulses.get(iso3);
}

async function sweepCountry(c: CountryMeta): Promise<CountryPulse | null> {
  const raw = await fetchNews(newsQueryFor(c), WINDOW_DAYS);
  if (raw.length === 0) return null;
  const headlines = toHeadlines(raw);
  const pulse: CountryPulse = {
    iso3: c.iso3,
    threat: scoreThreat(headlines),
    headlines: headlines.slice(0, KEEP_HEADLINES),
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
  try {
    return (await sweepCountry(c)) ?? have;
  } catch {
    return have;
  }
}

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
  let ok = 0;
  try {
    for (const c of sweepOrder()) {
      if (idle()) break; // nobody watching: stop so Railway can sleep the app
      try {
        if (await sweepCountry(c)) ok += 1;
      } catch (err) {
        console.error(`[sweep] ${c.iso3} failed`, err);
      }
      await new Promise((r) => setTimeout(r, GAP_MS));
    }
    lastFull = Date.now();
    console.log(`[sweep] complete · ${ok}/${TRACKED.length} countries · tension ${worldTension().score}`);
  } finally {
    sweeping = false;
  }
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
  const all = [...pulses.values()];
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
  const hotspots = ranked.filter((d) => d.score >= 60).length;
  const breadth = Math.min(100, (hotspots / Math.max(ranked.length, 1)) * 400);

  const score = ranked.length
    ? Math.round(0.6 * conflictLoad + 0.25 * gpFriction + 0.15 * breadth)
    : 0;
  const level: WorldTension['level'] = score >= 80 ? 5 : score >= 65 ? 4 : score >= 50 ? 3 : score >= 35 ? 2 : 1;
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
        drivers: ranked.filter((d) => d.score >= 60).slice(0, 12),
      },
    ],
    hotspots,
    coverage: { swept: pulses.size, total: TRACKED.length },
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
      await getGovernment(c.iso3);
    } catch {
      /* best effort */
    }
    await new Promise((r) => setTimeout(r, 2500));
  }
  console.log('[sweep] government profiles warmed');
}
