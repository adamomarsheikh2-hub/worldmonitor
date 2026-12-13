// Neutral country threat scoring from recent headlines. Each headline is
// matched against five signal families (armed conflict, terrorism, civil
// unrest, humanitarian crisis, escalation); the recency-weighted share of
// flagged coverage maps to a 0-100 threat score. Keyword rules nominate
// candidates; when AI classification is on (world/classify.ts) the model's
// category + severity replace the keyword guess for each headline it labels.
// Every score still traces back to the headlines that drove it.
import type { RawArticle } from '../types';

export type ThreatCategory = 'conflict' | 'terror' | 'unrest' | 'crisis' | 'escalation';
export type ThreatLevel = 'Stable' | 'Guarded' | 'Elevated' | 'High' | 'Severe';

export interface Headline {
  title: string;
  source: string;
  url: string;
  publishedMs: number;
  categories: ThreatCategory[];
  /** Categories the keyword rules matched (the nomination for AI review). */
  kw?: ThreatCategory[];
  /** Set when the categories come from the AI classifier. */
  ai?: { sev: 0 | 1 | 2 | 3; model: string };
}

export interface Threat {
  score: number;
  level: ThreatLevel;
  /** Recency-weighted flagged-headline share per category (0-100). */
  split: Record<ThreatCategory, number>;
  flagged: number;
  total: number;
  /** How the flagged headlines were categorised. */
  method: 'keywords' | 'ai' | 'mixed';
  /** Flagged-by-keyword headlines the AI has labelled / still to label. */
  aiLabeled: number;
  aiPending: number;
  aiModel: string | null;
}

// AI severity scales a headline's weight; severity 0 headlines are not flagged at all.
const SEV_WEIGHT = [0, 0.45, 0.85, 1] as const;

const rx = (words: string[]) =>
  new RegExp(`(^|[^a-z])(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'i');

const RULES: { cat: ThreatCategory; weight: number; re: RegExp }[] = [
  {
    cat: 'conflict',
    weight: 1,
    re: rx([
      'war ', 'wars ', 'airstrike', 'air strike', 'missile', 'drone strike', 'drones ', 'shelling',
      'artillery', 'killed', 'clashes', 'fighting', 'offensive', 'militia', 'rebels', 'rebel ',
      'insurgen', 'armed group', 'ceasefire', 'bombard', 'invasion', 'frontline', 'front line',
      'casualties', 'massacre', 'troops', 'paramilitary', 'gunfire', 'warplane', 'ballistic',
      'attack', 'raid', 'shooting', 'wounded', 'shot dead', 'hamas', 'hezbollah', 'genocide',
    ]),
  },
  {
    cat: 'terror',
    weight: 1,
    re: rx([
      'terror', 'suicide bomb', 'bombing', 'explosion', 'blast', 'hostage', 'kidnap', 'abduct',
      'jihadist', 'islamic state', 'isis', 'al-shabaab', 'al shabaab', 'boko haram', 'al-qaeda',
      'gunmen', 'extremist', 'houthi',
    ]),
  },
  {
    cat: 'unrest',
    weight: 0.7,
    re: rx([
      'protest', 'riot', 'coup', 'junta', 'crackdown', 'curfew', 'state of emergency', 'unrest',
      'demonstrators', 'tear gas', 'martial law', 'uprising', 'impeach', 'opposition leader arrested',
      'election violence', 'mass arrests',
    ]),
  },
  {
    cat: 'crisis',
    weight: 0.5,
    re: rx([
      'famine', 'humanitarian', 'refugee', 'displaced', 'cholera', 'outbreak', 'earthquake',
      'flood', 'cyclone', 'hurricane', 'hunger', 'starvation', 'drought', 'epidemic', 'evacuat',
    ]),
  },
  {
    cat: 'escalation',
    weight: 0.8,
    re: rx([
      'nuclear', 'mobiliz', 'mobilis', 'ultimatum', 'sanction', 'blockade', 'military exercise',
      'military drills', 'warship', 'border tension', 'airspace', 'threatens', 'retaliat',
      'military buildup', 'escalat',
    ]),
  },
];

const CATS: ThreatCategory[] = ['conflict', 'terror', 'unrest', 'crisis', 'escalation'];

export function classify(title: string): ThreatCategory[] {
  const t = ` ${title.toLowerCase()} `;
  return RULES.filter((r) => r.re.test(t)).map((r) => r.cat);
}

export function levelFor(score: number): ThreatLevel {
  if (score >= 75) return 'Severe';
  if (score >= 60) return 'High';
  if (score >= 45) return 'Elevated';
  if (score >= 25) return 'Guarded';
  return 'Stable';
}

function recency(ms: number, now: number): number {
  const h = (now - ms) / 3600000;
  if (h < 24) return 1;
  if (h < 48) return 0.75;
  return 0.5;
}

export function toHeadlines(raw: RawArticle[]): Headline[] {
  const seen = new Set<string>();
  const out: Headline[] = [];
  for (const a of raw) {
    const key = a.title.toLowerCase().slice(0, 80);
    if (seen.has(key)) continue;
    seen.add(key);
    const cats = classify(a.title);
    out.push({ ...a, categories: cats, kw: cats });
  }
  return out.sort((a, b) => b.publishedMs - a.publishedMs);
}

export function scoreThreat(headlines: Headline[], now = Date.now()): Threat {
  const split = Object.fromEntries(CATS.map((c) => [c, 0])) as Record<ThreatCategory, number>;
  const sample = headlines.slice(0, 40);
  let index = 0;
  let weightSum = 0;
  let flagged = 0;
  let aiLabeled = 0;
  let aiPending = 0;
  let aiModel: string | null = null;
  for (const h of sample) {
    const r = recency(h.publishedMs, now);
    weightSum += r;
    if (h.ai) {
      aiLabeled += 1;
      aiModel = h.ai.model;
    } else if ((h.kw ?? h.categories).length) aiPending += 1;
    if (h.categories.length === 0) continue;
    flagged += 1;
    const sevW = h.ai ? SEV_WEIGHT[h.ai.sev] : 1;
    const w = sevW * Math.max(...h.categories.map((c) => RULES.find((x) => x.cat === c)!.weight));
    // Several families in one headline (e.g. conflict + escalation) compound a little.
    index += r * w * (1 + 0.15 * (h.categories.length - 1));
    for (const c of h.categories) split[c] += r;
  }
  // Sparse coverage shouldn't read as alarming: normalise over at least 12.
  const denom = Math.max(weightSum, 12 * 0.75);
  const ratio = index / denom;
  const score = Math.max(2, Math.min(98, Math.round(100 * (1 - Math.exp(-2.6 * ratio)))));
  for (const c of CATS) split[c] = Math.round((100 * split[c]) / Math.max(weightSum, 1));
  const method = aiLabeled === 0 ? 'keywords' : aiPending === 0 ? 'ai' : 'mixed';
  return { score, level: levelFor(score), split, flagged, total: sample.length, method, aiLabeled, aiPending, aiModel };
}
