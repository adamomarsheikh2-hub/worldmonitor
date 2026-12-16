// Asteria Sentinel — API + static server (Railway entrypoint).
// Serves the built SPA and a small JSON API for the persisted "My List".
import express, { type NextFunction, type Request, type Response } from 'express';
import compression from 'compression';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { installSafeFetch } from './lib/safeFetch';
import { createStore, withDbRetry, type Mark } from './store';
import { worldRouter } from './world/routes';
import { onHotspotPass, restorePulses, startSweep } from './world/sweep';
import { events, initEvents } from './scoring/events';
import { seedPipeline } from './scoring/pipeline';
import { loadBaselines } from './scoring/baseline';
import { loadConflictHistory } from './scoring/ucdp';
import { loadAcled } from './scoring/acled';
import { restoreScores, runScoring, startScoring } from './scoring/scorer';
import { startGdacs } from './scoring/gdacs';
import { startTelegram } from './world/telegram';
import { startBriefs } from './world/briefs';
import { startChanges } from './world/changes';
import { bindStore } from './world/persist';
import { marketsRouter, startMarkets } from './markets/routes';
import { layersRouter, startLayers } from './layers/routes';
import {
  getAlerts,
  getCountries,
  getEconomics,
  getLiveSnapshot,
  getNews,
  getPredictions,
  getProfiles,
  getStatus,
  getTiers,
  getWfvi,
  restoreIngest,
  startIngestion,
  subscribe,
} from './ingest';

installSafeFetch(); // before any background job starts

// Load a local .env in development; in production the platform injects env vars.
try {
  process.loadEnvFile();
} catch {
  /* no .env file — env comes from the platform (e.g. Railway) */
}

// A stray rejection or exception must be logged, never silently ignored. An
// uncaught exception leaves the process in an unknown state: exit non-zero so
// Railway restarts it cleanly (restart policy ALWAYS in railway.json).
// A stray rejection is logged; a flood of them (20 in 10 minutes) means the
// process is in a bad state, so exit and let Railway restart it. One-off
// rejections from flaky upstream feeds shouldn't cause restart loops.
const rejections: number[] = [];
process.on('unhandledRejection', (reason) => {
  console.error('[process] unhandled rejection', reason);
  const now = Date.now();
  rejections.push(now);
  while (rejections.length && now - rejections[0] > 10 * 60 * 1000) rejections.shift();
  if (rejections.length >= 20) {
    console.error('[process] 20 unhandled rejections in 10 minutes — exiting');
    process.exitCode = 1;
    setTimeout(() => process.exit(1), 200);
  }
});
process.on('uncaughtException', (err) => {
  console.error('[process] uncaught exception — exiting', err);
  process.exitCode = 1;
  setTimeout(() => process.exit(1), 200);
});

let store = createStore();
const app = express();
app.disable('x-powered-by');
// Railway terminates TLS at exactly one proxy hop: trust only that hop so
// req.ip is the visitor and a forged X-Forwarded-For can't dodge rate limits.
app.set('trust proxy', 1);
// gzip everything except the SSE stream (compression would buffer the events).
app.use(
  compression({
    filter: (req, res) =>
      req.path === '/api/stream' ? false : compression.filter(req, res),
  }),
);
// Chat sends its conversation history, so it gets a bigger body allowance; the
// chat handler itself keeps only the most recent turns.
app.use('/api/chat', express.json({ limit: '256kb' }));
app.use(express.json({ limit: '64kb' }));

// ---- API ----
const api = express.Router();

// A DATABASE_URL that couldn't be reached at boot leaves My List / KV on the
// local (ephemeral) JSON file: say so instead of a bare "ok".
let storeFallback = false;
api.get('/health', (_req: Request, res: Response) => {
  let eventsKind: string | null = null;
  try {
    eventsKind = events().kind;
  } catch {
    /* not initialised yet */
  }
  const dbExpected = !!process.env.DATABASE_URL;
  const degraded = dbExpected && (store.kind !== 'postgres' || (eventsKind != null && eventsKind !== 'postgres'));
  res.json({ ok: true, degraded, store: store.kind, storeFallback, events: eventsKind });
});

// Real ingested data (news + economics), scored by the rule-based news scorer.
api.get('/news', (_req: Request, res: Response) => {
  res.json(getNews());
});

api.get('/economics', (_req: Request, res: Response) => {
  res.json(getEconomics());
});

// Per-country dossier feeds (signals, financial-centre intelligence, agreements).
api.get('/countries', (_req: Request, res: Response) => {
  res.json(getCountries());
});

// Live source health (news, World Bank, GDELT, policy, LLM) from ingest results.
api.get('/status', (_req: Request, res: Response) => {
  res.json(getStatus());
});

// ---- WFVI intelligence (index, alerts, policy predictions) ----
// WFVI (Wealth Flight Vulnerability Index) per country, with sub-scores + trend.
api.get('/wfvi', (_req: Request, res: Response) => {
  res.json(getWfvi());
});

// Active alerts (Medium and above), ranked by severity.
api.get('/alerts', (_req: Request, res: Response) => {
  res.json(getAlerts());
});

// Prediction models: policy passage.
api.get('/predictions', (_req: Request, res: Response) => {
  res.json(getPredictions());
});

// Per-country intelligence profiles (WFVI, policy events, sector mix, exposure).
api.get('/profiles', (_req: Request, res: Response) => {
  res.json(getProfiles());
});

// Target-market tiers with wealth-concentration figures.
api.get('/tiers', (_req: Request, res: Response) => {
  res.json(getTiers());
});

// Live push (Server-Sent Events): server pushes WFVI + alerts on each refresh,
// so the dashboard updates without polling.
api.get('/stream', (req: Request, res: Response) => {
  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders?.();

  const send = (event: string, data: unknown) => {
    res.write(`event: ${event}\n`);
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  };

  // Seed the client with the current snapshot immediately.
  send('snapshot', getLiveSnapshot());

  const unsub = subscribe((snap) => send('snapshot', snap));
  const heartbeat = setInterval(() => res.write(': ping\n\n'), 25000);

  req.on('close', () => {
    clearInterval(heartbeat);
    unsub();
    res.end();
  });
});

api.get('/list', async (_req: Request, res: Response) => {
  try {
    res.json(await store.getAll());
  } catch (err) {
    console.error('GET /api/list failed', err);
    res.status(500).json({ error: 'failed to load list' });
  }
});

api.patch('/list/:id', async (req: Request, res: Response) => {
  const { id } = req.params;
  const body = (req.body ?? {}) as Partial<Mark>;
  const patch: Partial<Mark> = {};
  if (typeof body.saved === 'boolean') patch.saved = body.saved;
  if (typeof body.prio === 'boolean') patch.prio = body.prio;
  if (typeof body.note === 'string' || body.note === null) patch.note = body.note;
  try {
    res.json(await store.setMark(id, patch));
  } catch (err) {
    console.error('PATCH /api/list failed', err);
    res.status(500).json({ error: 'failed to update list' });
  }
});

app.use('/api', worldRouter);
app.use('/api', marketsRouter);
app.use('/api', layersRouter);
app.use('/api', api);

// Unknown API routes get a JSON 404, never the SPA's index.html.
app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'not found' });
});

// Body-parser and handler errors (413 too large, 400 bad JSON/encoding, …) as
// JSON instead of Express's HTML error page.
app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
  if (res.headersSent) return next(err);
  const e = err as { status?: number; statusCode?: number; type?: string; expose?: boolean; message?: string };
  const status = Number(e?.status ?? e?.statusCode) || 500;
  if (status >= 500) console.error('[http] request failed', err);
  const message =
    status === 413
      ? 'Request too large.'
      : status < 500 && e?.expose !== false
        ? e?.message || 'Bad request.'
        : 'Internal error.';
  res.status(status).json({ error: message });
});

// ---- Static SPA (production build) ----
// In dev the client is served by Vite; this only kicks in once `dist/` exists.
const distDir = path.join(process.cwd(), 'dist');
if (existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (_req: Request, res: Response) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

const port = Number(process.env.PORT) || 8080;

async function boot() {
  try {
    // Retry a few times first: one transient error must not move saves to
    // ephemeral disk for the life of the process.
    await (store.kind === 'postgres' ? withDbRetry('store', () => store.init()) : store.init());
  } catch (err) {
    // A bad/unreachable DATABASE_URL must not take the whole app down — fall
    // back to the local store so news, dossier and the UI still serve.
    console.error(`Store init failed (${store.kind}); falling back to json-file store`, err);
    if (store.kind === 'postgres') {
      store = createStore(false);
      storeFallback = true;
      try {
        await store.init();
      } catch (err2) {
        console.error('Fallback store init also failed', err2);
      }
    }
  }
  bindStore(store);
  // Serve the last saved state immediately; fresh data is fetched in the background.
  // Events store (threat scoring) first: the sweep and publisher feeds write to it.
  await initEvents();
  await seedPipeline().catch((err) => console.error('[boot] event seed failed', err));
  await Promise.all([
    restoreIngest().catch((err) => console.error('[boot] ingest snapshot restore failed', err)),
    restorePulses().catch((err) => console.error('[boot] sweep snapshot restore failed', err)),
    loadBaselines().catch((err) => console.error('[boot] baseline load failed', err)),
    loadConflictHistory().catch((err) => console.error('[boot] UCDP load failed', err)),
    loadAcled().catch((err) => console.error('[boot] ACLED load failed', err)),
  ]);
  await restoreScores().catch((err) => console.error('[boot] score restore failed', err));
  app.listen(port, () => {
    console.log(`Asteria Sentinel server listening on :${port} (store: ${store.kind})`);
    startIngestion();
    startSweep();
    startGdacs();
    void startScoring();
    // Score as soon as the flashpoints have fresh coverage, not 15 minutes later.
    onHotspotPass(() => void runScoring('hotspot pass'));
    // Baseline sources refresh themselves when their weekly cache expires.
    setInterval(() => {
      void loadBaselines().catch(() => {});
      void loadConflictHistory().catch(() => {});
      void loadAcled().catch(() => {});
    }, 24 * 3600000);
    startTelegram();
    startBriefs();
    startChanges();
    startMarkets();
    startLayers();
  });
}

boot();
