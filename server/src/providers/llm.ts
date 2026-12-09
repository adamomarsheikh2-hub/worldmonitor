// OpenRouter client (OpenAI-compatible chat completions) tuned for free models.
//
// Free-model limits on OpenRouter: 20 requests/minute, and 50 requests/day for
// accounts with < $10 of credits ever purchased (1,000/day at >= $10). This
// client paces calls, keeps a daily budget that resets at 00:00 UTC, and walks
// a fallback chain of models when one is down or rate-limited.
//
// Env:
//   OPENROUTER_API_KEY      required to enable AI features
//   OPENROUTER_MODELS       comma-separated fallback chain (default below)
//   OPENROUTER_DAILY_LIMIT  requests/day to allow (default 45 — under the 50 cap)

const ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions';

// `openrouter/free` routes to whichever free model is available; the named
// models are fallbacks if the router itself is busy.
const DEFAULT_MODELS = ['openrouter/free', 'google/gemma-4-31b-it:free', 'meta/muse-ember-1.1:free'];

const MIN_GAP_MS = 3200; // stay under 20 requests/minute

export function llmEnabled(): boolean {
  return !!process.env.OPENROUTER_API_KEY;
}

function models(): string[] {
  const env = process.env.OPENROUTER_MODELS?.split(',').map((m) => m.trim()).filter(Boolean);
  return env?.length ? env : DEFAULT_MODELS;
}

function dailyLimit(): number {
  const n = Number(process.env.OPENROUTER_DAILY_LIMIT);
  return Number.isFinite(n) && n > 0 ? n : 45;
}

// ---- budget + pacing --------------------------------------------------------
const utcDay = () => new Date().toISOString().slice(0, 10);
let day = utcDay();
let used = 0;
let exhaustedDay: string | null = null; // provider said "daily limit reached"
let nextSlot = 0;
let lastModel: string | null = null;

function rollDay() {
  const d = utcDay();
  if (d !== day) {
    day = d;
    used = 0;
    exhaustedDay = null;
  }
}

/** Requests left today (0 when the provider has told us we're out). */
export function llmRemaining(): number {
  rollDay();
  if (exhaustedDay === day) return 0;
  return Math.max(0, dailyLimit() - used);
}

export function llmInfo() {
  return { enabled: llmEnabled(), remaining: llmRemaining(), limit: dailyLimit(), model: lastModel };
}

async function pace(): Promise<void> {
  const now = Date.now();
  const wait = Math.max(0, nextSlot - now);
  nextSlot = Math.max(now, nextSlot) + MIN_GAP_MS;
  if (wait) await new Promise((r) => setTimeout(r, wait));
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ChatOptions {
  maxTokens?: number;
  temperature?: number;
  json?: boolean;
  timeoutMs?: number;
}

/** One chat completion through the fallback chain. Returns the text, or null. */
export async function chat(messages: ChatMessage[], opts: ChatOptions = {}): Promise<string | null> {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) return null;

  for (const model of models()) {
    if (llmRemaining() <= 0) return null;
    await pace();
    used += 1;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 45000);
    try {
      const res = await fetch(ENDPOINT, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${key}`,
          'Content-Type': 'application/json',
          'X-Title': 'worldmonitor',
        },
        body: JSON.stringify({
          model,
          messages,
          temperature: opts.temperature ?? 0.35,
          max_tokens: opts.maxTokens ?? 900,
          ...(opts.json ? { response_format: { type: 'json_object' } } : {}),
        }),
      });
      if (res.status === 429) {
        const body = await res.text();
        // Daily cap: stop for the rest of the UTC day. Per-minute cap: try the next model.
        if (/per[- ]day|daily/i.test(body)) {
          exhaustedDay = day;
          console.warn('[llm] OpenRouter daily free-model limit reached');
          return null;
        }
        continue;
      }
      if (!res.ok) continue; // model unavailable / bad request — try the next one
      const json = (await res.json()) as { choices?: { message?: { content?: string } }[] };
      const text = json.choices?.[0]?.message?.content?.trim();
      if (!text) continue;
      lastModel = model;
      return text;
    } catch {
      continue;
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

/** Extract a JSON object from model output (tolerates code fences and stray prose). */
export function parseJsonObject<T>(text: string | null): T | null {
  if (!text) return null;
  const cleaned = text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start < 0 || end <= start) return null;
    try {
      return JSON.parse(cleaned.slice(start, end + 1)) as T;
    } catch {
      return null;
    }
  }
}

/** Chat expecting a JSON object back. */
export async function chatJson<T>(messages: ChatMessage[], opts: ChatOptions = {}): Promise<T | null> {
  return parseJsonObject<T>(await chat(messages, { ...opts, json: true }));
}
