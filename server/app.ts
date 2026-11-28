import express, { type ErrorRequestHandler } from 'express';
import { areas, sampleAir, type Area, type CityAir, type LiveAir } from '../src/air.ts';
import { cityQuery, geocodeCity, GeocodingError } from './geocode.ts';
import { ProviderMemo } from './memo.ts';
import { modelCity, openMeteoAir } from './open-meteo.ts';
import { explain, googleAir, googleAirAt, type Explanation } from './providers.ts';
import { securityHeaders } from './security.ts';
import { isArea, sampleRecommendation } from './selection.ts';
import { speakWithVasudha } from './voice.ts';

const minute = 60_000;

function limiter(limit: number) {
  let started = Date.now();
  let count = 0;
  return () => {
    const now = Date.now();
    if (now - started >= minute) {
      count = 0;
      started = now;
    }
    return count++ < limit;
  };
}

class RequestLimitError extends Error {}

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

export function createApp({
  env = process.env,
  request = fetch,
  development = false,
}: { env?: NodeJS.ProcessEnv; request?: typeof fetch; development?: boolean } = {}) {
  const app = express();
  const aiAllowed = limiter(20);
  const airAllowed = limiter(12);
  const voiceAllowed = limiter(6);
  const explanations = new ProviderMemo<Explanation>(48, 10 * minute);
  const voices = new ProviderMemo<Buffer>(12, 10 * minute);
  const mapsKey = env.ENABLE_GOOGLE_AIR === 'true' ? env.GOOGLE_MAPS_API_KEY?.trim() : undefined;
  const useAirModel = !mapsKey && env.ENABLE_OPEN_METEO === 'true';
  const liveProvider = mapsKey ? 'google' : useAirModel ? 'open-meteo' : undefined;
  const modeledPresets = new ProviderMemo<LiveAir>(3, 5 * minute);
  const modeledCities = new ProviderMemo<CityAir | undefined>(32, 5 * minute);
  const geminiKey = env.GEMINI_API_KEY?.trim();
  const gnaniKey = env.GNANI_API_KEY?.trim();
  const model = env.GEMINI_MODEL?.trim() || 'gemini-3.1-flash-lite';
  const release = env.SAANS_RELEASE_COMMIT;
  const commit = release && /^[a-f0-9]{40}$/.test(release) ? release : undefined;

  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.set(securityHeaders);
    // Vite injects development styles and needs a local hot-reload connection.
    if (development) res.removeHeader('Content-Security-Policy');
    next();
  });
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (req.method === 'POST') {
      if (req.get('Sec-Fetch-Site') === 'cross-site') {
        res.status(403).json({ error: 'Cross-site requests are not accepted' });
        return;
      }
      if (!req.is('application/json')) {
        res.status(415).json({ error: 'Use application/json for this request' });
        return;
      }
    }
    next();
  }, express.json({ limit: '2kb' }));

  function claimAirRequest() {
    if (!airAllowed()) throw new RequestLimitError();
  }

  async function loadAir(area: Area, mode: unknown) {
    if (mode !== 'live') return sampleAir(area);
    try {
      if (mapsKey) {
        claimAirRequest();
        return await googleAir(area, mapsKey, Date.now(), request);
      }
      if (useAirModel) {
        return await modeledPresets.get(area, async () => {
          claimAirRequest();
          const { latitude, longitude } = areas[area];
          return openMeteoAir({ latitude, longitude }, Date.now(), request);
        });
      }
    } catch {
      // A failed live request uses the explicitly labeled sample view.
    }
    return { ...sampleAir(area), fallback: true };
  }

  async function loadCity(query: string): Promise<CityAir | undefined> {
    if (mapsKey) {
      claimAirRequest();
      const place = await geocodeCity(query, mapsKey, request);
      if (place) {
        const air = await googleAirAt(place.coordinates, mapsKey, Date.now(), request);
        return { locationName: place.locationName, air };
      }
      return;
    }
    return modeledCities.get(query.toLowerCase(), async () => {
      claimAirRequest();
      const place = await modelCity(query, request);
      if (!place) return;
      const air = await openMeteoAir(place.coordinates, Date.now(), request);
      return { locationName: place.locationName, air };
    }, Boolean);
  }

  app.get('/api/config', (_req, res) => {
    res.json({ liveAir: Boolean(liveProvider), liveProvider, gemini: Boolean(geminiKey), voice: Boolean(gnaniKey), commit });
  });

  app.get('/api/air', async (req, res) => {
    if (!isArea(req.query.area)) { res.status(400).json({ error: 'Unknown area' }); return; }
    res.json(await loadAir(req.query.area, req.query.mode));
  });

  app.post('/api/city', async (req, res) => {
    const query = cityQuery(req.body);
    if (!query) { res.status(400).json({ error: 'Enter an Indian city name, optionally followed by its state.' }); return; }
    if (!liveProvider) { res.status(503).json({ error: 'Live city search is not configured.' }); return; }

    try {
      const city = await loadCity(query);
      if (!city) {
        res.status(404).json({ error: 'No matching Indian city. Try the city name followed by its state.' });
        return;
      }
      res.json(city);
    } catch (error) {
      if (error instanceof RequestLimitError) {
        res.set('Retry-After', '60').status(429).json({ error: 'City search is busy. Try again in a minute.' });
        return;
      }
      if (error instanceof GeocodingError && error.code === 'configuration') {
        res.status(503).json({ error: 'Google Maps access is unavailable. The existing view is unchanged.' });
        return;
      }
      res.status(502).json({ error: 'Fresh AQI is unavailable for this city. The existing view is unchanged.' });
    }
  });

  app.post('/api/explain', async (req, res) => {
    const selection = sampleRecommendation(req.body);
    if (!selection) { res.status(400).json({ error: 'Invalid scenario, profile, or topic' }); return; }
    const { action, topic } = selection;
    const result = await explanations.get(
      JSON.stringify([model, topic, action]),
      () => explain(action, topic, geminiKey && aiAllowed() ? geminiKey : undefined, model, request),
      (reply) => reply.source === 'gemini',
    );
    res.json(result);
  });

  app.post('/api/voice', async (req, res) => {
    const selection = sampleRecommendation(req.body);
    if (!selection) { res.status(400).json({ error: 'Invalid scenario, profile, or topic' }); return; }
    if (!gnaniKey) { res.status(503).json({ error: 'Voice playback is not configured' }); return; }
    try {
      const script = `Here is your sample air quality recommendation for ${areas[selection.area].name}. ${selection.action.body}`;
      const audio = await voices.get(script, () => {
        if (!voiceAllowed()) throw new RequestLimitError();
        return speakWithVasudha(script, gnaniKey, request);
      });
      res.type('audio/mpeg').send(audio);
    } catch (error) {
      if (error instanceof RequestLimitError) {
        res.set('Retry-After', '60').status(429).json({ error: 'Voice playback is busy. Try again in a minute.' });
        return;
      }
      res.status(502).json({ error: 'Vasudha audio is temporarily unavailable.' });
    }
  });

  app.use('/api', (_req, res) => res.status(404).json({ error: 'Unknown API endpoint' }));
  app.use('/api', apiError);
  return app;
}
