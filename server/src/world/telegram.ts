// Telegram public channels, read through their public web preview
// (https://t.me/s/<channel>) — no account, bot or API key needed. Each post is
// tagged with the countries it mentions and the threat categories it matches,
// then kept in a rolling in-memory buffer for the news terminal and briefs.
//
// Env: TELEGRAM_CHANNELS — comma-separated "handle" or "handle:Label" list to
// override the default set below.
import { decodeHTML } from 'entities';
import { tagCountries } from './geotag';
import { classify, type ThreatCategory } from './threat';
import { onWake, whileActive } from '../activity';

export interface ChannelDef {
  handle: string;
  label: string;
  /** Short note on who runs it / its slant, shown next to posts. */
  note: string;
}

// A deliberately mixed set — wires, regional outlets, OSINT aggregators and
// state media from different sides — each labelled so readers see the source.
const DEFAULT_CHANNELS: ChannelDef[] = [
  { handle: 'insiderpaper', label: 'Insider Paper', note: 'Breaking-news wire' },
  { handle: 'AJENews_Official', label: 'Al Jazeera English', note: 'Qatar-based broadcaster' },
  { handle: 'france24_en', label: 'France 24', note: 'French public broadcaster' },
  { handle: 'guardian', label: 'The Guardian', note: 'UK newspaper' },
  { handle: 'KyivIndependent_official', label: 'Kyiv Independent', note: 'Ukrainian outlet' },
  { handle: 'wartranslated', label: 'WarTranslated', note: 'Translates RU/UA war footage & posts' },
  { handle: 'WarMonitors', label: 'War Monitors', note: 'OSINT aggregator' },
  { handle: 'clashreport', label: 'Clash Report', note: 'OSINT aggregator' },
  { handle: 'middle_east_spectator', label: 'Middle East Spectator', note: 'OSINT, Middle East' },
  { handle: 'militarysummary', label: 'Military Summary', note: 'Russia-leaning analysis' },
  { handle: 'presstv', label: 'Press TV', note: 'Iranian state media' },
  { handle: 'bellingcat', label: 'Bellingcat', note: 'Open-source investigations' },
];

function channels(): ChannelDef[] {
  const env = process.env.TELEGRAM_CHANNELS?.split(',').map((s) => s.trim()).filter(Boolean);
  if (!env?.length) return DEFAULT_CHANNELS;
  return env.map((entry) => {
    const [handle, label] = entry.split(':');
    const known = DEFAULT_CHANNELS.find((c) => c.handle.toLowerCase() === handle.toLowerCase());
    return known ?? { handle, label: label || handle, note: 'Telegram channel' };
  });
}

export interface TelegramPost {
  id: string;
  kind: 'telegram';
  channel: string;
  source: string;
  sourceNote: string;
  url: string;
  title: string;
  text: string;
  publishedMs: number;
  countries: string[];
  categories: ThreatCategory[];
}

const MAX_POSTS = 800;
const REFRESH_MS = 4 * 60 * 1000;
const GAP_MS = 1500;

const posts = new Map<string, TelegramPost>();
const channelStatus = new Map<string, { ok: boolean; lastOk: number | null; count: number }>();

function htmlToText(html: string): string {
  return decodeHTML(
    html
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, '')
      .replace(/‎/g, ''),
  )
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function firstLine(text: string): string {
  // Join short lead-ins ("Leader X:") with what follows until there is a real headline.
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  let line = lines[0] ?? text;
  for (let i = 1; i < lines.length && (line.length < 60 || /[:：]$/.test(line)); i++) line = `${line} ${lines[i]}`;
  const clean = line;
  return clean.length > 220 ? `${clean.slice(0, 217)}…` : clean;
}

export function parseChannelPage(html: string, ch: ChannelDef): TelegramPost[] {
  const out: TelegramPost[] = [];
  const chunks = html.split('data-post="').slice(1);
  for (const chunk of chunks) {
    const id = chunk.slice(0, chunk.indexOf('"'));
    const textStart = chunk.indexOf('tgme_widget_message_text');
    if (textStart < 0) continue; // media-only post
    const open = chunk.indexOf('>', textStart);
    const close = chunk.indexOf('</div>', open);
    if (open < 0 || close < 0) continue;
    const text = htmlToText(chunk.slice(open + 1, close));
    if (text.length < 25) continue;
    const time = /<time datetime="([^"]+)"/.exec(chunk)?.[1];
    const publishedMs = time ? Date.parse(time) : NaN;
    if (!Number.isFinite(publishedMs)) continue;
    out.push({
      id: `tg:${id}`,
      kind: 'telegram',
      channel: ch.handle,
      source: ch.label,
      sourceNote: ch.note,
      url: `https://t.me/${id}`,
      title: firstLine(text),
      text: text.slice(0, 1200),
      publishedMs,
      countries: tagCountries(text),
      categories: classify(text),
    });
  }
  return out;
}

async function fetchChannel(ch: ChannelDef): Promise<number> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(`https://t.me/s/${encodeURIComponent(ch.handle)}`, {
      signal: controller.signal,
      headers: { 'User-Agent': 'Mozilla/5.0 (worldmonitor)' },
    });
    if (!res.ok) throw new Error(`http ${res.status}`);
    const items = parseChannelPage(await res.text(), ch);
    for (const p of items) posts.set(p.id, p);
    channelStatus.set(ch.handle, { ok: items.length > 0, lastOk: items.length ? Date.now() : null, count: items.length });
    return items.length;
  } catch {
    const prev = channelStatus.get(ch.handle);
    channelStatus.set(ch.handle, { ok: false, lastOk: prev?.lastOk ?? null, count: 0 });
    return 0;
  } finally {
    clearTimeout(timer);
  }
}

function trim() {
  if (posts.size <= MAX_POSTS) return;
  const sorted = [...posts.values()].sort((a, b) => b.publishedMs - a.publishedMs);
  for (const p of sorted.slice(MAX_POSTS)) posts.delete(p.id);
}

let running = false;
async function refresh(): Promise<void> {
  if (running) return;
  running = true;
  try {
    for (const ch of channels()) {
      await fetchChannel(ch);
      await new Promise((r) => setTimeout(r, GAP_MS));
    }
    trim();
  } finally {
    running = false;
  }
}

export function startTelegram(): void {
  refresh().catch((err) => console.error('[telegram] refresh failed', err));
  const run = () => refresh().catch((err) => console.error('[telegram] refresh failed', err));
  whileActive(run, REFRESH_MS);
  onWake(run);
}

/** Recent posts, newest first, optionally only those mentioning a country. */
export function telegramPosts(opts: { iso3?: string; limit?: number; sinceMs?: number } = {}): TelegramPost[] {
  let list = [...posts.values()];
  if (opts.iso3) list = list.filter((p) => p.countries.includes(opts.iso3!));
  if (opts.sinceMs) list = list.filter((p) => p.publishedMs >= opts.sinceMs!);
  return list.sort((a, b) => b.publishedMs - a.publishedMs).slice(0, opts.limit ?? 100);
}

export function telegramStatus() {
  return channels().map((c) => ({ handle: c.handle, label: c.label, note: c.note, ...(channelStatus.get(c.handle) ?? { ok: false, lastOk: null, count: 0 }) }));
}
