import express, { type ErrorRequestHandler } from 'express';
import { areas, choices, makePlan, sampleAir, topics, type Area, type Profile, type Topic } from '../src/air.ts';
import { explain, googleAir, type Explanation } from './providers.ts';
import { speakWithVasudha } from './voice.ts';
import { ProviderMemo } from './memo.ts';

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
const voiceAllowed = limiter(6);
const explanations = new ProviderMemo<Explanation>(48, 10 * 60_000);
const voices = new ProviderMemo<Buffer>(12, 10 * 60_000);
class VoiceQuotaError extends Error {}
const mapsKey = process.env.ENABLE_GOOGLE_AIR === 'true' ? process.env.GOOGLE_MAPS_API_KEY : undefined;
const geminiKey = process.env.GEMINI_API_KEY;
const gnaniKey = process.env.GNANI_API_KEY?.trim();
const release = process.env.SAANS_RELEASE_COMMIT;
const deployedCommit = release && /^[a-f0-9]{40}$/.test(release) ? release : undefined;

async function loadAir(area: Area, mode: unknown) {
  if (mode !== 'live') return sampleAir(area);
  if (mapsKey && airAllowed()) {
    try { return await googleAir(area, mapsKey); } catch { /* Retain the explicitly labeled sample view. */ }
  }
  return { ...sampleAir(area), fallback: true };
}

app.get('/api/config', (_req, res) => res.json({ liveAir: Boolean(mapsKey), gemini: Boolean(geminiKey), voice: Boolean(gnaniKey), commit: deployedCommit }));
app.get('/api/air', async (req, res) => {
  if (!isArea(req.query.area)) { res.status(400).json({ error: 'Unknown area' }); return; }
  res.json(await loadAir(req.query.area, req.query.mode));
});
function sampleRecommendation(body: unknown) {
  if (!body || typeof body !== 'object') return;
  const { area, profile, topic } = body as Record<string, unknown>;
  if (!isArea(area) || !isProfile(profile) || !isTopic(topic)) return;
  const action = makePlan(profile, sampleAir(area)).find((item) => item.id === topic);
  if (action) return { action, area, topic };
}

app.post('/api/explain', async (req, res) => {
  const selection = sampleRecommendation(req.body);
  if (!selection) { res.status(400).json({ error: 'Invalid scenario, profile, or topic' }); return; }
  const { action, topic } = selection;
  const model = process.env.GEMINI_MODEL ?? 'gemini-3.1-flash-lite';
  const result = await explanations.get(
    JSON.stringify([model, topic, action]),
    () => explain(action, topic, geminiKey && aiAllowed() ? geminiKey : undefined, model),
    (reply) => reply.source === 'gemini',
  );
  res.json(result);
});
app.post('/api/voice', async (req, res) => {
  const selection = sampleRecommendation(req.body);
  if (!selection) { res.status(400).json({ error: 'Invalid scenario, profile, or topic' }); return; }
  if (!gnaniKey) { res.status(503).json({ error: 'Voice playback is not configured' }); return; }

  try {
    const text = `Here is your sample air quality recommendation for ${areas[selection.area].name}. ${selection.action.body}`;
    const audio = await voices.get(text, () => {
      if (!voiceAllowed()) throw new VoiceQuotaError();
      return speakWithVasudha(text, gnaniKey);
    });
    res.type('audio/mpeg').send(audio);
  } catch (error) {
    if (error instanceof VoiceQuotaError) {
      res.set('Retry-After', '60').status(429).json({ error: 'Voice playback is busy. Try again in a minute.' });
      return;
    }
    res.status(502).json({ error: 'Vasudha audio is temporarily unavailable.' });
  }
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

export default app;
