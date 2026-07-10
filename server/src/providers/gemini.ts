// Gemini analysis pass. Enriches a scored NewsItem with real, written
// UAE-lens analysis (structured JSON). Free-tier friendly: thinking disabled,
// short output, and callers cache by id so each article is enriched once.
import type { Level, NewsItem } from '../types';

const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models';

export interface Enrichment {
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

const LEVEL_ENUM = ['High', 'Medium', 'Low'];
const ACTION_ENUM = ['Invest', 'Allocate', 'Partner', 'Contact', 'Monitor', 'Urgent Review', 'Avoid'];

const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    detail: { type: 'string' },
    why: { type: 'string' },
    opportunity: { type: 'string' },
    risk: { type: 'string' },
    actionLine: { type: 'string' },
    relevance: { type: 'string', enum: LEVEL_ENUM },
    deal: { type: 'string', enum: LEVEL_ENUM },
    riskLevel: { type: 'string', enum: LEVEL_ENUM },
    marketImpact: { type: 'string', enum: LEVEL_ENUM },
    action: { type: 'string', enum: ACTION_ENUM },
  },
  required: [
    'summary',
    'detail',
    'why',
    'opportunity',
    'risk',
    'actionLine',
    'relevance',
    'deal',
    'riskLevel',
    'marketImpact',
    'action',
  ],
};

export function geminiEnabled(): boolean {
  return !!process.env.GEMINI_API_KEY;
}

function buildPrompt(item: NewsItem, articleText?: string | null): string {
  const hasBody = !!articleText && articleText.length > 0;
  const lines = [
    'You are an objective global financial-intelligence analyst serving institutional investors.',
    'Produce fair, balanced, unbiased analysis. Do not favour any single country, fund or region;',
    'weigh all parties even-handedly and note who benefits and who is exposed.',
    hasBody
      ? 'Analyze the article below, grounded strictly in its content.'
      : 'You are given ONLY a news headline (no article body). Analyze it objectively.',
    hasBody
      ? 'Base every field on the article; do not invent facts beyond it.'
      : 'Do NOT invent specific facts, figures, names or quotes beyond what the headline supports.',
    'Be concise, factual and professional. No preamble.',
    '',
    `Headline: "${item.headline}"`,
    `Source: ${item.source}`,
    `Country: ${item.country}`,
    `Category: ${item.category}`,
    `Detected sectors: ${item.sectors.join(', ')}`,
  ];
  if (hasBody) {
    lines.push('', 'Article body (may be truncated):', articleText.slice(0, 6000));
  }
  lines.push(
    '',
    'Return JSON with:',
    '- summary: one crisp sentence restating the development.',
    hasBody
      ? '- detail: 1-2 sentences of the key context/implication from the article.'
      : '- detail: 1-2 sentences of context/implication, headline-grounded.',
    '- why: why it matters — its broader significance for the sector, market or region (1-2 sentences).',
    '- opportunity: the principal opportunity or positive implication for investors (one sentence).',
    '- risk: the key risk or watch-item (one sentence).',
    '- actionLine: short recommended next step (max ~10 words).',
    '- relevance, deal, riskLevel, marketImpact: rate High/Medium/Low objectively.',
    '- action: Invest (high-conviction opportunity), Allocate (lower-priority but worth some resources),',
    '  Partner, Contact, Monitor, Urgent Review, or Avoid.',
  );
  return lines.join('\n');
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function callGemini(
  item: NewsItem,
  key: string,
  model: string,
  articleText?: string | null,
): Promise<Enrichment | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);
  try {
    const res = await fetch(`${ENDPOINT}/${model}:generateContent?key=${key}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [{ parts: [{ text: buildPrompt(item, articleText) }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: RESPONSE_SCHEMA,
          temperature: 0.35,
          maxOutputTokens: 1400,
          thinkingConfig: { thinkingBudget: 0 },
        },
      }),
    });
    if (res.status === 429) return null; // rate-limited; caller may retry
    if (!res.ok) return null;
    const json = (await res.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    };
    const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) return null;
    return JSON.parse(text) as Enrichment;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Enrich one item via Gemini (one 429 retry with backoff). Returns null on failure. */
export async function enrichNews(
  item: NewsItem,
  articleText?: string | null,
): Promise<Partial<NewsItem> | null> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null;
  const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash-lite';

  let e = await callGemini(item, key, model, articleText);
  if (!e) {
    await sleep(12000); // back off past the per-minute limit, retry once
    e = await callGemini(item, key, model, articleText);
  }
  if (!e) return null;

  return {
    summary: e.summary,
    detail: e.detail,
    why: e.why,
    opportunity: e.opportunity,
    risk: e.risk,
    actionLine: e.actionLine,
    relevance: e.relevance,
    deal: e.deal,
    riskLevel: e.riskLevel,
    marketImpact: e.marketImpact,
    action: e.action,
  };
}
