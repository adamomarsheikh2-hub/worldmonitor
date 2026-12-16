// Telegram public channels, read through their public web preview
// (https://t.me/s/<channel>) — no account, bot or API key needed. Each post is
// tagged with the countries it mentions and the threat categories it matches,
// then kept in a rolling in-memory buffer for the news terminal and briefs.
//
// Posts are cleaned of signatures and links to the channel, adverts are skipped,
// and sport, entertainment and history are left out (newsfilter.ts). Who runs
// each channel is in newsSources.ts and docs/providers/news-sources.md.
//
// Env: TELEGRAM_CHANNELS — comma-separated "handle" or "handle:Label" list to
// override the default set below.
import { decodeHTML } from 'entities';
import { classify, type ThreatCategory } from './threat';
import { onWake, whileActive } from '../activity';
import { withDeadline } from '../lib/deadline';
import { isOffTopic } from './newsfilter';
import { placeOf } from './place';
import { sourceInfo } from './newsSources';
import { actorsOf } from '../scoring/attribution';

export interface ChannelDef {
  handle: string;
  label: string;
}

// A deliberately mixed set: outlets, open-source (OSINT) channels, and the
// official or partisan voices of both sides of the main wars, each labelled.
// Added 2026-12-16 from the channels axonia.us shows on its public pages: Quds
// News Network and TASS (its English channel). Its other ones post in Russian or
// Ukrainian only, which the country and category rules can't read.
// Dropped: Bellingcat (silent since 2024), The Guardian (its RSS feed has more).
const DEFAULT_CHANNELS: ChannelDef[] = [
  { handle: 'AJENews_Official', label: 'Al Jazeera English' },
  { handle: 'france24_en', label: 'France 24' },
  { handle: 'KyivIndependent_official', label: 'Kyiv Independent' },
  { handle: 'allafrica', label: 'allAfrica' },
  { handle: 'liveuamap', label: 'Liveuamap' },
  { handle: 'insiderpaper', label: 'Insider Paper' },
  { handle: 'wartranslated', label: 'WarTranslated' },
  { handle: 'AMK_Mapping', label: 'AMK Mapping' },
  { handle: 'WarMonitors', label: 'War Monitors' },
  { handle: 'clashreport', label: 'Clash Report' },
  { handle: 'middle_east_spectator', label: 'Middle East Spectator' },
  { handle: 'militarysummary', label: 'Military Summary' },
  { handle: 'TheCradleMedia', label: 'The Cradle' },
  { handle: 'QudsNen', label: 'Quds News Network' },
  { handle: 'englishabuali', label: 'Abu Ali Express' },
  { handle: 'presstv', label: 'Press TV' },
  { handle: 'tassagency_en', label: 'TASS' },
  { handle: 'United24media', label: 'UNITED24 Media' },
];

function channels(): ChannelDef[] {
  const env = process.env.TELEGRAM_CHANNELS?.split(',').map((s) => s.trim()).filter(Boolean);
  if (!env?.length) return DEFAULT_CHANNELS;
  return env.map((entry) => {
    const [handle, label] = entry.split(':');
    const known = DEFAULT_CHANNELS.find((c) => c.handle.toLowerCase() === handle.toLowerCase());
    return known ?? { handle, label: label || handle };
  });
}

/** Who runs the channel / its slant, shown next to posts (newsSources.ts). */
const noteOf = (ch: ChannelDef): string => sourceInfo(ch.label)?.note ?? 'Telegram channel';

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
  /** Where it happens, the lead country first; `mentioned` are only named in it. */
  countries: string[];
  mentioned: string[];
  actors: string[];
  categories: ThreatCategory[];
}

const PER_CHANNEL = 120; // a busy channel must not push the quiet ones out of memory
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

// Signatures, links back to the channel and calls to follow: not part of the news.
const SIGNATURE = [
  /\s*🔗?\s*Tap the link for more:?\s*(?:https?:\/\/\S+)?/giu,
  /\s*(?:Read|Read more|Full story|More|Source link):\s*https?:\/\/\S+/giu,
  /\s*(?:Follow|Subscribe(?: to)?|Join)\s+@\w+[^\n]*/giu,
  /\s*🔵\s*(?:Military Summary|Военные Сводки)[^\n]*/gu,
  /\s*@(?:PressTV|insiderpaper|QudsNen|TheCradleMedia|tassagency_en|IntelSlava)\b/giu,
  /\s*READ MORE\s*$/gu,
];
const ADVERT = /casino|sportsbook|rainbet|promo code|bonus code|use code|giveaway|boost (?:the|our) channel|sponsored|buymeacoffee|patreon\.com/i;
const stripSignature = (t: string): string =>
  SIGNATURE.reduce((s, re) => s.replace(re, ''), t)
    .replace(/[ \t]+([.,])/g, '$1')
    .trim();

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
    const text = stripSignature(htmlToText(chunk.slice(open + 1, close)));
    if (text.length < 25 || ADVERT.test(text)) continue;
    const time = /<time datetime="([^"]+)"/.exec(chunk)?.[1];
    const publishedMs = time ? Date.parse(time) : NaN;
    if (!Number.isFinite(publishedMs)) continue;
    const title = firstLine(text);
    if (isOffTopic(title, ch.label)) continue;
    const place = placeOf(title, text);
    out.push({
      id: `tg:${id}`,
      kind: 'telegram',
      channel: ch.handle,
      source: ch.label,
      sourceNote: noteOf(ch),
      url: `https://t.me/${id}`,
      title,
      text: text.slice(0, 1200),
      publishedMs,
      countries: place.countries,
      mentioned: place.mentioned,
      actors: actorsOf(title),
      categories: classify(title, text),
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
  const per = new Map<string, number>();
  for (const p of [...posts.values()].sort((a, b) => b.publishedMs - a.publishedMs)) {
    const n = (per.get(p.channel) ?? 0) + 1;
    per.set(p.channel, n);
    if (n > PER_CHANNEL) posts.delete(p.id);
  }
}

let running = false;
async function refresh(): Promise<void> {
  if (running) return;
  running = true;
  try {
    for (const ch of channels()) {
      // Hard limit: one request that never settles must not stop every later refresh.
      await withDeadline(fetchChannel(ch), 25_000, ch.handle).catch(() => {
        const prev = channelStatus.get(ch.handle);
        channelStatus.set(ch.handle, { ok: false, lastOk: prev?.lastOk ?? null, count: 0 });
      });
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

/** Recent posts, newest first, optionally only those about a country (it happens there, or it is the attacker). */
export function telegramPosts(opts: { iso3?: string; limit?: number; sinceMs?: number } = {}): TelegramPost[] {
  let list = [...posts.values()];
  if (opts.iso3) list = list.filter((p) => p.countries.includes(opts.iso3!) || p.actors.includes(opts.iso3!));
  if (opts.sinceMs) list = list.filter((p) => p.publishedMs >= opts.sinceMs!);
  return list.sort((a, b) => b.publishedMs - a.publishedMs).slice(0, opts.limit ?? 100);
}

export function telegramStatus() {
  return channels().map((c) => ({ handle: c.handle, label: c.label, note: noteOf(c), ...(channelStatus.get(c.handle) ?? { ok: false, lastOk: null, count: 0 }) }));
}
