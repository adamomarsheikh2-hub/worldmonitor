// GDELT 2.0 provider (keyless). The spec's Macro-Stability sub-score is driven
// by geopolitical instability; GDELT quantifies exactly that from global news
// coverage. We use the DOC 2.0 "tonechart" mode, which returns the emotional
// tone distribution of coverage matching a query, and derive:
//   - volume:      total matching articles (coverage intensity)
//   - avgTone:     weighted mean tone (negative = adverse / instability)
//   - instability: a 0-100 macro-instability signal (higher = more unstable)
const ENDPOINT = 'https://api.gdeltproject.org/api/v2/doc/doc';

// Instability / capital-flight themes layered onto the country query.
const INSTABILITY_TERMS =
  '(protest OR unrest OR instability OR crisis OR sanction OR "capital control" OR "tax" OR default OR turmoil OR strike OR crackdown)';

export interface GdeltSignal {
  volume: number;
  avgTone: number;
  /** 0-100 macro-instability proxy (higher = more adverse). */
  instability: number;
}

interface ToneBin {
  bin: number;
  count: number;
}

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

// GDELT asks for ≤ 1 request / 5s. Reserve a slot ≥ 5.2s after the previous one
// so ingest stays compliant. (Ingest calls this sequentially, so no races.)
const MIN_GAP_MS = 5200;
let nextSlot = 0;
async function throttle(): Promise<void> {
  const now = Date.now();
  const wait = Math.max(0, nextSlot - now);
  nextSlot = Math.max(now, nextSlot) + MIN_GAP_MS;
  if (wait) await new Promise((r) => setTimeout(r, wait));
}

/** GDELT turned the request away (HTTP 429 or its plain-text notice); asking again soon won't help. */
export class GdeltRefused extends Error {}

/**
 * Query GDELT for recent coverage of a country's instability themes.
 * Returns null when there is no coverage; throws when the request failed
 * (GdeltRefused when GDELT is limiting us), so the caller can say why.
 */
export async function fetchInstability(term: string, windowDays = 7): Promise<GdeltSignal | null> {
  const query = `${term} ${INSTABILITY_TERMS}`;
  const url =
    `${ENDPOINT}?query=${encodeURIComponent(query)}` +
    `&mode=tonechart&timespan=${windowDays}d&format=json`;

  await throttle();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'Mozilla/5.0 (AsteriaSentinel/1.0)' },
    });
    if (res.status === 429) throw new GdeltRefused('HTTP 429: too many requests');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    // GDELT rate-limits with a plain-text notice instead of JSON.
    const raw = await res.text();
    if (!raw.trim().startsWith('{')) throw new GdeltRefused(raw.trim().slice(0, 120) || 'empty answer');
    const json = JSON.parse(raw) as { tonechart?: ToneBin[] };
    const bins = json.tonechart;
    if (!bins || bins.length === 0) return null;

    let total = 0;
    let weighted = 0;
    for (const b of bins) {
      const count = Number(b.count) || 0;
      total += count;
      weighted += (Number(b.bin) || 0) * count;
    }
    if (total === 0) return null;
    const avgTone = weighted / total;

    // Negative tone => higher instability. Nudge up when coverage volume is
    // heavy (a lot of adverse coverage is itself a signal).
    let instability = clamp(50 - avgTone * 6, 0, 100);
    if (total > 400) instability = clamp(instability + 6, 0, 100);
    else if (total > 150) instability = clamp(instability + 3, 0, 100);

    return { volume: total, avgTone: Number(avgTone.toFixed(2)), instability: Math.round(instability) };
  } finally {
    clearTimeout(timer);
  }
}
