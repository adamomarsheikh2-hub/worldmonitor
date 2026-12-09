// AI analysis pass for news items (OpenRouter free models via ./llm).
// Enriches a rule-scored NewsItem with written, neutral analysis. Callers cache
// by id so each article is enriched at most once.
import type { Level, NewsItem } from '../types';
import { chat, llmEnabled, parseJsonObject } from './llm';

const LEVELS: Level[] = ['High', 'Medium', 'Low'];
const ACTIONS = ['Invest', 'Allocate', 'Partner', 'Contact', 'Monitor', 'Urgent Review', 'Avoid'];

interface Enrichment {
  summary: string;
  detail: string;
  why: string;
  opportunity: string;
  risk: string;
  actionLine: string;
  relevance: Level;
  deal: Level;
  riskLevel: Level;
  marketImpact: Level;
  action: string;
}

export const analysisEnabled = llmEnabled;

const SYSTEM =
  'You are an objective global news and markets analyst. Produce fair, balanced, unbiased analysis. ' +
  'Do not favour any country, fund or region; note who benefits and who is exposed. ' +
  'Be concise, factual and professional. Reply with a single JSON object only — no prose, no code fences.';

function buildPrompt(item: NewsItem, articleText?: string | null): string {
  const hasBody = !!articleText && articleText.length > 0;
  const lines = [
    hasBody
      ? 'Analyze the article below, grounded strictly in its content. Do not invent facts beyond it.'
      : 'You are given ONLY a news headline (no article body). Do NOT invent specific facts, figures, names or quotes beyond what it supports.',
    '',
    `Headline: "${item.headline}"`,
    `Source: ${item.source}`,
    `Country: ${item.country}`,
    `Category: ${item.category}`,
    `Detected sectors: ${item.sectors.join(', ')}`,
  ];
  if (hasBody) lines.push('', 'Article body (may be truncated):', articleText.slice(0, 6000));
  lines.push(
    '',
    'Return a JSON object with exactly these keys:',
    '- "summary": one crisp sentence restating the development.',
    '- "detail": 1-2 sentences of key context / implication.',
    '- "why": why it matters for the sector, market or region (1-2 sentences).',
    '- "opportunity": the principal opportunity or positive implication (one sentence).',
    '- "risk": the key risk or watch-item (one sentence).',
    '- "actionLine": short recommended next step (max ~10 words).',
    '- "relevance", "deal", "riskLevel", "marketImpact": each exactly "High", "Medium" or "Low".',
    `- "action": exactly one of ${ACTIONS.map((a) => `"${a}"`).join(', ')}.`,
  );
  return lines.join('\n');
}

const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
const lvl = (v: unknown): Level | null => (LEVELS.includes(v as Level) ? (v as Level) : null);

/** Enrich one item. Returns null if AI is off, out of budget, or the reply is unusable. */
export async function enrichNews(
  item: NewsItem,
  articleText?: string | null,
): Promise<Partial<NewsItem> | null> {
  if (!llmEnabled()) return null;
  const text = await chat(
    [
      { role: 'system', content: SYSTEM },
      { role: 'user', content: buildPrompt(item, articleText) },
    ],
    { maxTokens: 900, json: true },
  );
  const e = parseJsonObject<Partial<Enrichment>>(text);
  if (!e) {
    if (text) console.warn(`[analysis] unparseable reply: ${text.slice(0, 200)}`);
    return null;
  }

  // Free models occasionally drift from the schema: keep only valid fields.
  const patch: Partial<NewsItem> = {};
  for (const k of ['summary', 'detail', 'why', 'opportunity', 'risk', 'actionLine'] as const) {
    const v = str(e[k]);
    if (v) patch[k] = v;
  }
  for (const k of ['relevance', 'deal', 'riskLevel', 'marketImpact'] as const) {
    const v = lvl(e[k]);
    if (v) patch[k] = v;
  }
  if (typeof e.action === 'string' && ACTIONS.includes(e.action)) patch.action = e.action;
  if (!(patch.summary && patch.why)) {
    console.warn(`[analysis] reply missing fields: ${JSON.stringify(e).slice(0, 200)}`);
    return null;
  }
  return patch;
}
