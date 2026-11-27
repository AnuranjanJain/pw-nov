import express, { type ErrorRequestHandler } from 'express';
import { areas, choices, makePlan, sampleAir, topics, type Area, type Profile, type Topic } from '../src/air.ts';
import { explain, googleAir } from './providers.ts';

const app = express();
app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY' });
  next();
});
app.use('/api', (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
}, express.json({ limit: '2kb' }));

function isArea(value: unknown): value is Area {
  return typeof value === 'string' && Object.hasOwn(areas, value);
}
function isTopic(value: unknown): value is Topic {
  return typeof value === 'string' && Object.hasOwn(topics, value);
}
function isProfile(value: unknown): value is Profile {
  return Boolean(value && typeof value === 'object' && Object.entries(choices).every(([key, options]) =>
    (options as readonly unknown[]).includes((value as Record<string, unknown>)[key])));
}

function limiter(limit: number) {
  let started = Date.now();
  let count = 0;
  return () => {
    const now = Date.now();
    if (now - started >= 60_000) { count = 0; started = now; }
    return count++ < limit;
  };
}
const aiAllowed = limiter(20);
const airAllowed = limiter(12);
const mapsKey = process.env.ENABLE_GOOGLE_AIR === 'true' ? process.env.GOOGLE_MAPS_API_KEY : undefined;
const geminiKey = process.env.GEMINI_API_KEY;
const release = process.env.SAANS_RELEASE_COMMIT;
const deployedCommit = release && /^[a-f0-9]{40}$/.test(release) ? release : undefined;

async function loadAir(area: Area, mode: unknown) {
  if (mode !== 'live') return sampleAir(area);
  if (mapsKey && airAllowed()) {
    try { return await googleAir(area, mapsKey); } catch { /* Retain the explicitly labeled sample view. */ }
  }
  return { ...sampleAir(area), fallback: true };
}

app.get('/api/config', (_req, res) => res.json({ liveAir: Boolean(mapsKey), gemini: Boolean(geminiKey), commit: deployedCommit }));
app.get('/api/air', async (req, res) => {
  if (!isArea(req.query.area)) { res.status(400).json({ error: 'Unknown area' }); return; }
  res.json(await loadAir(req.query.area, req.query.mode));
});
app.post('/api/explain', async (req, res) => {
  const { area, profile, topic } = req.body ?? {};
  if (!isArea(area) || !isProfile(profile) || !isTopic(topic)) {
    res.status(400).json({ error: 'Invalid scenario, profile, or topic' }); return;
  }
  const air = sampleAir(area);
  const action = makePlan(profile, air).find((item) => item.id === topic)!;
  res.json(await explain(action, topic, geminiKey && aiAllowed() ? geminiKey : undefined, process.env.GEMINI_MODEL ?? 'gemini-3.1-flash-lite'));
});
app.use('/api', (_req, res) => res.status(404).json({ error: 'Unknown API endpoint' }));
const apiError: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) { next(error); return; }
  if (error.type === 'entity.too.large') {
    res.status(413).json({ error: 'Request body is too large' });
  } else if (error.type === 'entity.parse.failed') {
    res.status(400).json({ error: 'Invalid JSON body' });
  } else {
    res.status(500).json({ error: 'Request could not be completed' });
  }
};
app.use('/api', apiError);

if (process.argv.includes('--dev')) {
  const { createServer } = await import('vite');
  const vite = await createServer({ server: { middlewareMode: true } });
  app.use(vite.middlewares);
} else {
  app.use(express.static('dist'));
}
const port = Number(process.env.PORT ?? 4173);
const server = app.listen(port, process.env.HOST ?? '127.0.0.1', () => {
  const address = server.address();
  if (address && typeof address === 'object') console.log(`Saans listening on port ${address.port}`);
});
