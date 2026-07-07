// Asteria Sentinel — API + static server (Railway entrypoint).
// Serves the built SPA and a small JSON API for the persisted "My List".
import express, { type Request, type Response } from 'express';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { createStore, type Mark } from './store';
import { getCountries, getEconomics, getNews, getStatus, startIngestion } from './ingest';

// Load a local .env in development; in production the platform injects env vars.
try {
  process.loadEnvFile();
} catch {
  /* no .env file — env comes from the platform (e.g. Railway) */
}

let store = createStore();
const app = express();
app.use(express.json());

// ---- API ----
const api = express.Router();

api.get('/health', (_req: Request, res: Response) => {
  res.json({ ok: true, store: store.kind });
});

// Real ingested data (news + economics), UAE-lens scored.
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

// Live source health (Google News, World Bank, Gemini) from real ingest results.
api.get('/status', (_req: Request, res: Response) => {
  res.json(getStatus());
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

app.use('/api', api);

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
    await store.init();
  } catch (err) {
    // A bad/unreachable DATABASE_URL must not take the whole app down — fall
    // back to the local store so news, dossier and the UI still serve.
    console.error(`Store init failed (${store.kind}); falling back to json-file store`, err);
    if (store.kind === 'postgres') {
      store = createStore(false);
      try {
        await store.init();
      } catch (err2) {
        console.error('Fallback store init also failed', err2);
      }
    }
  }
  app.listen(port, () => {
    console.log(`Asteria Sentinel server listening on :${port} (store: ${store.kind})`);
    startIngestion();
  });
}

boot();
