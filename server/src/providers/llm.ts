// OpenRouter client (OpenAI-compatible chat completions).
//
// Default chain: a cheap paid model first (DeepSeek V4.1 Flash, ~$0.02 / $0.20
// per million tokens in / out), then free models as backup. Free models are
// capped by OpenRouter at 20 requests/minute and 50/day (1,000/day once >= $10
// of credits have been bought); paid models have no platform cap, so the daily
// limit here is purely a spending guard.
//
// Env:
//   OPENROUTER_API_KEY      required to enable AI features
//   OPENROUTER_MODELS       comma-separated fallback chain (default below)
//   OPENROUTER_DAILY_LIMIT  requests/day to allow across all models (default 45)

const ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions';

const DEFAULT_MODELS = [
  'deepseek/deepseek-v4.1-flash-1017',
  'openrouter/free',
  'nvidia/nemotron-3-ultra-550b-a55b:free',
  'meta/muse-ember-1.1:free',
];

const FREE_GAP_MS = 3200; // free models: stay under 20 requests/minute
const PAID_GAP_MS = 250;

const isFree = (model: string) => model === 'openrouter/free' || model.endsWith(':free');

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
let freeExhaustedDay: string | null = null; // OpenRouter said the free-model daily cap is hit
let nextSlot = 0;
let lastModel: string | null = null;

function rollDay() {
  const d = utcDay();
  if (d !== day) {
    day = d;
    used = 0;
    freeExhaustedDay = null;
  }
}

/** Requests left today under the app's own daily limit. */
export function llmRemaining(): number {
  rollDay();
  return Math.max(0, dailyLimit() - used);
}

// Rolling diagnostics (since boot), exposed on /api/status.
const stats = {
  calls: 0,
  ok: 0,
  costUsd: 0,
  tokensIn: 0,
  tokensOut: 0,
  failures: {} as Record<string, number>,
  routedTo: {} as Record<string, number>,
  /** Per feature (ChatOptions.tag): calls, cost and tokens, to see what the budget goes on. */
  byFeature: {} as Record<string, { calls: number; costUsd: number; tokensIn: number; tokensOut: number }>,
};
function fail(model: string, reason: string, detail = '') {
  stats.failures[reason] = (stats.failures[reason] ?? 0) + 1;
  console.warn(`[llm] ${model} failed: ${reason}${detail ? ` — ${detail.slice(0, 240)}` : ''}`);
}

export function llmInfo() {
  return { enabled: llmEnabled(), remaining: llmRemaining(), limit: dailyLimit(), model: lastModel, stats };
}

async function pace(gapMs: number): Promise<void> {
  const now = Date.now();
  const wait = Math.max(0, nextSlot - now);
  nextSlot = Math.max(now, nextSlot) + gapMs;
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
  /** Limit for the whole fallback chain, for requests a visitor is waiting on. */
  totalMs?: number;
  /** Which feature is calling, for the cost breakdown in /api/status. */
  tag?: string;
}

/** One chat completion through the fallback chain. Returns the text, or null. */
export async function chat(messages: ChatMessage[], opts: ChatOptions = {}): Promise<string | null> {
  return (await complete(messages, opts))?.text ?? null;
}

/** Like chat(), but also reports which model OpenRouter actually routed to. */
export async function complete(
  messages: ChatMessage[],
  opts: ChatOptions = {},
): Promise<{ text: string; model: string } | null> {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) return null;

  const deadline = opts.totalMs ? Date.now() + opts.totalMs : Infinity;
  for (const model of models()) {
    if (deadline - Date.now() < 3000) {
      fail(model, 'out of time');
      return null;
    }
    if (llmRemaining() <= 0) return null;
    const free = isFree(model);
    if (free && freeExhaustedDay === day) continue;
    await pace(free ? FREE_GAP_MS : PAID_GAP_MS);
    used += 1;
    stats.calls += 1;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.min(opts.timeoutMs ?? 45000, deadline - Date.now()));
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
          // Paid model: answer directly, no hidden reasoning tokens to pay for.
          // Free models mostly must reason: keep it short and out of the reply, and
          // leave room so the answer itself isn't cut off.
          max_tokens: free ? Math.max(opts.maxTokens ?? 900, 3000) : (opts.maxTokens ?? 900),
          reasoning: free ? { effort: 'low', exclude: true } : { enabled: false },
          usage: { include: true },
          ...(opts.json ? { response_format: { type: 'json_object' } } : {}),
        }),
      });
      if (res.status === 429) {
        const body = await res.text();
        // Free-model daily cap: skip free models for the rest of the UTC day.
        if (free && /per[- ]day|daily/i.test(body)) {
          freeExhaustedDay = day;
          console.warn('[llm] OpenRouter daily free-model limit reached');
          continue;
        }
        fail(model, 'http 429', body);
        continue;
      }
      if (!res.ok) {
        fail(model, `http ${res.status}`, await res.text().catch(() => ''));
        continue; // model unavailable / bad request — try the next one
      }
      const json = (await res.json()) as {
        model?: string;
        error?: { message?: string };
        usage?: { prompt_tokens?: number; completion_tokens?: number; cost?: number };
        choices?: { finish_reason?: string; message?: { content?: string; reasoning?: string } }[];
      };
      stats.tokensIn += json.usage?.prompt_tokens ?? 0;
      stats.tokensOut += json.usage?.completion_tokens ?? 0;
      stats.costUsd += json.usage?.cost ?? 0;
      const f = (stats.byFeature[opts.tag ?? 'other'] ??= { calls: 0, costUsd: 0, tokensIn: 0, tokensOut: 0 });
      f.calls += 1;
      f.costUsd += json.usage?.cost ?? 0;
      f.tokensIn += json.usage?.prompt_tokens ?? 0;
      f.tokensOut += json.usage?.completion_tokens ?? 0;
      const choice = json.choices?.[0];
      const text = choice?.message?.content?.trim();
      if (!text) {
        fail(
          json.model ?? model,
          json.error ? 'provider error' : `empty content (finish: ${choice?.finish_reason ?? '?'}${choice?.message?.reasoning ? ', reasoning only' : ''})`,
          json.error?.message ?? '',
        );
        continue;
      }
      // JSON cut off at the token limit can't be read: let the next model try.
      if (opts.json && !parseJsonObject(text)) {
        fail(json.model ?? model, choice?.finish_reason === 'length' ? 'json cut off' : 'invalid json');
        continue;
      }
      stats.ok += 1;
      const routed = json.model ?? model;
      stats.routedTo[routed] = (stats.routedTo[routed] ?? 0) + 1;
      lastModel = routed;
      return { text, model: routed };
    } catch (err) {
      fail(model, (err as Error).name === 'AbortError' ? 'timeout' : 'network', String(err));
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
