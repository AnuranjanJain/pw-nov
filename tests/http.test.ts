import assert from 'node:assert/strict';
import { once } from 'node:events';
import test, { type TestContext } from 'node:test';
import { createApp } from '../server/app.ts';
import { securityHeaders } from '../server/security.ts';
import { defaults } from '../src/air.ts';

async function serve(t: TestContext, options: Parameters<typeof createApp>[0] = { env: {} }) {
  const server = createApp(options).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const root = `http://127.0.0.1:${address.port}`;
  const get = (path: string) => fetch(root + path);
  const post = (path: string, body: string, headers: Record<string, string> = {}) => fetch(root + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body,
  });
  return { get, post };
}

const selection = { area: 'delhi', profile: defaults, topic: 'indoor' };
const mp3 = Buffer.alloc(160);
mp3.write('ID3');

test('the running API stays useful without keys and rejects invalid request bodies', async (t) => {
  const { get, post } = await serve(t);
  const config = await get('/api/config');
  assert.deepEqual(await config.json(), { liveAir: false, gemini: false, voice: false });
  assert.equal(config.headers.get('cache-control'), 'no-store');
  for (const [key, value] of Object.entries(securityHeaders)) assert.equal(config.headers.get(key), value, key);
  assert.equal((await get('/api/air?area=constructor')).status, 400);
  assert.equal((await get('/api/unregistered')).status, 404);

  const air = await (await get('/api/air?area=noida&mode=live')).json();
  assert.equal(air.source, 'sample');
  assert.equal(air.fallback, true);
  assert.equal(air.current.aqi, 438);

  const rules = await (await post('/api/explain', JSON.stringify(selection))).json();
  assert.equal(rules.source, 'rules');
  const malformed = await post('/api/explain', '{"broken"');
  assert.equal(malformed.status, 400);
  assert.equal((await malformed.json()).error, 'Invalid JSON body');
  assert.equal((await post('/api/explain', JSON.stringify({ ...selection, topic: 'constructor' }))).status, 400);
  assert.equal((await post('/api/explain', JSON.stringify({ padding: 'x'.repeat(3000) }))).status, 413);
  assert.equal((await post('/api/voice', JSON.stringify({ ...selection, text: 'Arbitrary speech' }))).status, 400);
  assert.equal((await post('/api/voice', JSON.stringify({ ...selection, profile: { ...defaults, unknown: true } }))).status, 400);
  assert.equal((await post('/api/voice', JSON.stringify(selection), { 'Sec-Fetch-Site': 'cross-site' })).status, 403);
  assert.equal((await post('/api/explain', 'plain text', { 'Content-Type': 'text/plain' })).status, 415);
  assert.equal((await post('/api/voice', JSON.stringify(selection))).status, 503);
});

test('live Maps serves fresh CPCB data and falls back immediately when readings age out', async (t) => {
  let stale = false;
  let calls = 0;
  const { get } = await serve(t, {
    env: { ENABLE_GOOGLE_AIR: 'true', GOOGLE_MAPS_API_KEY: 'maps-test' },
    request: async (url, init) => {
      calls++;
      assert.equal(new Headers(init?.headers).get('X-Goog-Api-Key'), 'maps-test');
      if (String(url).endsWith('forecast:lookup')) {
        const { period } = JSON.parse(String(init?.body));
        return Response.json({ hourlyForecasts: [{ dateTime: period.startTime, indexes: [{ code: 'ind_cpcb', aqi: 234 }] }] });
      }
      assert.match(String(url), /currentConditions:lookup$/);
      const at = new Date(Date.now() - (stale ? 4 * 60 * 60_000 : 1_000));
      return Response.json({ dateTime: at.toISOString(), indexes: [{ code: 'ind_cpcb', aqi: 350 }] });
    },
  });

  const live = await (await get('/api/air?area=delhi&mode=live')).json();
  assert.equal(live.source, 'google');
  assert.equal(live.current.aqi, 350);
  assert.equal(live.forecast[0].aqi, 234);
  stale = true;
  const fallback = await (await get('/api/air?area=delhi&mode=live')).json();
  assert.equal(fallback.source, 'sample');
  assert.equal(fallback.fallback, true);
  assert.equal(calls, 4);
});

test('Gemini retries a failed explanation then coalesces and caches identical successes', async (t) => {
  let calls = 0;
  const { post } = await serve(t, {
    env: { GEMINI_API_KEY: 'gemini-test' },
    request: async (url, init) => {
      assert.match(String(url), /^https:\/\/generativelanguage\.googleapis\.com\//);
      assert.equal(new Headers(init?.headers).get('X-Goog-Api-Key'), 'gemini-test');
      assert.doesNotMatch(String(init?.body), /household"|schedule"|gemini-test/);
      if (++calls === 1) return new Response(null, { status: 503 });
      return Response.json({ candidates: [{ content: { parts: [{ text: '{"text":"Filter the air in the room you use most."}' }] } }] });
    },
  });
  const ask = async () => (await post('/api/explain', JSON.stringify(selection))).json();
  assert.equal((await ask()).source, 'rules');
  const burst = await Promise.all([ask(), ask(), ask()]);
  assert.ok(burst.every((reply) => reply.source === 'gemini'));
  assert.deepEqual(await ask(), burst[0]);
  assert.equal(calls, 2);
});

test('voice cache hits keep working after the per-instance generation limit', async (t) => {
  let calls = 0;
  const { post } = await serve(t, {
    env: { GNANI_API_KEY: 'gnani-test' },
    request: async (_url, init) => {
      calls++;
      const input = JSON.parse(String(init?.body));
      assert.ok(input.text.startsWith('Here is your sample air quality recommendation for '));
      assert.equal(input.voice, 'Vasudha');
      assert.equal(new Headers(init?.headers).get('X-API-Key-ID'), 'gnani-test');
      return new Response(mp3, { headers: { 'Content-Type': 'audio/mpeg' } });
    },
  });

  for (const area of ['delhi', 'noida']) {
    for (const topic of ['indoor', 'outdoor', 'travel']) {
      const voice = await post('/api/voice', JSON.stringify({ ...selection, area, topic }));
      assert.equal(voice.status, 200);
      assert.equal(voice.headers.get('content-type'), 'audio/mpeg');
      assert.deepEqual(Buffer.from(await voice.arrayBuffer()), mp3);
    }
  }
  const limited = await post('/api/voice', JSON.stringify({ ...selection, area: 'gurugram' }));
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get('retry-after'), '60');
  assert.equal((await post('/api/voice', JSON.stringify(selection))).status, 200);
  assert.equal(calls, 6);
});

test('voice provider failures return a safe error and a retry can succeed', async (t) => {
  let calls = 0;
  const { post } = await serve(t, {
    env: { GNANI_API_KEY: 'gnani-test' },
    request: async () => ++calls === 1
      ? Response.json({ detail: 'Internal provider diagnostics' }, { status: 503 })
      : new Response(mp3, { headers: { 'Content-Type': 'audio/mpeg' } }),
  });
  const result = await post('/api/voice', JSON.stringify(selection));
  assert.equal(result.status, 502);
  assert.deepEqual(await result.json(), { error: 'Vasudha audio is temporarily unavailable.' });
  assert.equal((await post('/api/voice', JSON.stringify(selection))).status, 200);
  assert.equal(calls, 2);
});

test('city search resolves an Indian locality and sends only its coordinates to Air Quality', async (t) => {
  const lookups: string[] = [];
  const { post } = await serve(t, {
    env: { ENABLE_GOOGLE_AIR: 'true', GOOGLE_MAPS_API_KEY: 'server-test-key' },
    request: async (input, init) => {
      const url = new URL(String(input));
      lookups.push(url.pathname);
      if (url.hostname === 'maps.googleapis.com') {
        assert.equal(url.searchParams.get('address'), 'Mumbai, Maharashtra');
        assert.equal(url.searchParams.get('components'), 'country:IN');
        return Response.json({ status: 'OK', results: [{
          types: ['locality', 'political'],
          address_components: [
            { long_name: 'Mumbai', types: ['locality'] },
            { long_name: 'Maharashtra', types: ['administrative_area_level_1'] },
            { short_name: 'IN', types: ['country'] },
          ],
          geometry: { location: { lat: 19.07, lng: 72.88 } },
        }] });
      }

      const body = JSON.parse(String(init?.body));
      assert.deepEqual(body.location, { latitude: 19.07, longitude: 72.88 });
      assert.equal(new Headers(init?.headers).get('X-Goog-Api-Key'), 'server-test-key');
      if (url.pathname.endsWith('forecast:lookup')) {
        return Response.json({ hourlyForecasts: [{ dateTime: body.period.startTime, indexes: [{ code: 'ind_cpcb', aqi: 130 }] }] });
      }
      return Response.json({ dateTime: new Date().toISOString(), indexes: [{ code: 'ind_cpcb', aqi: 163 }] });
    },
  });
  const response = await post('/api/city', JSON.stringify({ query: '  Mumbai,   Maharashtra ' }));
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.locationName, 'Mumbai, Maharashtra');
  assert.equal(data.air.source, 'google');
  assert.equal(data.air.current.aqi, 163);
  assert.equal(data.air.forecast[0].aqi, 130);
  assert.equal(lookups.length, 3);
  assert.doesNotMatch(JSON.stringify(data), /server-test-key|latitude|longitude/);
});

test('invalid, non-Indian, and provider-denied searches make no Air Quality call', async (t) => {
  let lookups = 0;
  const { post } = await serve(t, {
    env: { ENABLE_GOOGLE_AIR: 'true', GOOGLE_MAPS_API_KEY: 'server-test-key' },
    request: async (input) => {
      const url = new URL(String(input));
      assert.equal(url.hostname, 'maps.googleapis.com');
      if (++lookups === 1) return Response.json({ status: 'OK', results: [{
        types: ['locality'],
        address_components: [{ short_name: 'US', types: ['country'] }],
      }] });
      return Response.json({ status: 'REQUEST_DENIED', error_message: 'private provider diagnostic' });
    },
  });
  assert.equal((await post('/api/city', JSON.stringify({ query: '12 Example Road' }))).status, 400);
  assert.equal((await post('/api/city', JSON.stringify({ query: 'Cambridge' }))).status, 404);
  const denied = await post('/api/city', JSON.stringify({ query: 'Mumbai' }));
  assert.equal(denied.status, 503);
  assert.doesNotMatch(await denied.text(), /private provider diagnostic/);
  assert.equal(lookups, 2);
});

test('the configured air model serves both city search and preset views without a Maps key', async (t) => {
  const calls = { geocode: 0, air: 0 };
  let failed = false;
  const { post, get } = await serve(t, {
    env: { ENABLE_OPEN_METEO: 'true' },
    request: async (input) => {
      const url = new URL(String(input));
      if (url.hostname === 'geocoding-api.open-meteo.com') {
        calls.geocode++;
        return Response.json({ results: [
          { name: 'Mumbai', admin1: 'Maharashtra', country_code: 'IN', feature_code: 'PPLA', latitude: 19.07, longitude: 72.88 },
        ] });
      }
      assert.equal(url.hostname, 'air-quality-api.open-meteo.com');
      calls.air++;
      if (failed) return new Response(null, { status: 429 });
      const hour = new Date().toISOString().slice(0, 13) + ':00';
      return Response.json({ current: { time: hour, us_aqi: 151, pm2_5: 64.5 } });
    },
  });
  const flags = await (await get('/api/config')).json();
  assert.equal(flags.liveProvider, 'open-meteo');
  const first = await post('/api/city', JSON.stringify({ query: 'Mumbai' }));
  assert.equal(first.status, 200);
  const city = await first.json();
  assert.equal(city.locationName, 'Mumbai, Maharashtra');
  assert.equal(city.air.source, 'open-meteo');
  assert.deepEqual(await (await post('/api/city', JSON.stringify({ query: 'mumbai' }))).json(), city);
  assert.deepEqual(calls, { geocode: 1, air: 1 });

  const preset = await (await get('/api/air?area=noida&mode=live')).json();
  assert.equal(preset.source, 'open-meteo');
  failed = true;
  const fallback = await (await get('/api/air?area=delhi&mode=live')).json();
  assert.equal(fallback.source, 'sample');
  assert.equal(fallback.fallback, true);
  const denied = await post('/api/city', JSON.stringify({ query: 'Pune' }));
  assert.equal(denied.status, 502);
  assert.match((await denied.json()).error, /existing view is unchanged/);
});

test('live city Gemini and Vasudha use the verified household plan and reject changed snapshots', async (t) => {
  const calls = { air: 0, gemini: 0, voice: 0 };
  const { post, get } = await serve(t, {
    env: { ENABLE_OPEN_METEO: 'true', GEMINI_API_KEY: 'gemini-test', GNANI_API_KEY: 'voice-test' },
    request: async (input, init) => {
      const url = new URL(String(input));
      if (url.hostname === 'geocoding-api.open-meteo.com') {
        return Response.json({ results: [
          { name: 'Noida', admin1: 'Uttar Pradesh', country_code: 'IN', feature_code: 'PPLA', latitude: 28.54, longitude: 77.39 },
        ] });
      }
      if (url.hostname === 'air-quality-api.open-meteo.com') {
        calls.air++;
        return Response.json({ current: { time: new Date().toISOString().slice(0, 13) + ':00', us_aqi: 310 } });
      }
      const body = JSON.parse(String(init?.body));
      if (url.hostname === 'generativelanguage.googleapis.com') {
        calls.gemini++;
        assert.doesNotMatch(String(init?.body), /Noida|planToken|"household"/);
        assert.match(JSON.parse(body.contents[0].parts[0].text).action.body, /Keep the pickup time/);
        return Response.json({ candidates: [{ content: { parts: [{ text: '{"text":"Keep school pickup short."}' }] } }] });
      }
      assert.equal(url.hostname, 'api.vachana.ai');
      calls.voice++;
      assert.match(body.text, /current city air outlook.*Keep the pickup time/);
      return new Response(new Uint8Array(mp3), { headers: { 'Content-Type': 'audio/mpeg' } });
    },
  });
  const city = await (await post('/api/city', JSON.stringify({ query: 'Noida' }))).json();
  assert.equal(city.air.source, 'open-meteo');
  assert.equal(typeof city.air.planToken, 'string');
  const preset = await (await get('/api/air?area=noida&mode=live')).json();
  assert.equal(typeof preset.planToken, 'string');
  const body = { planToken: city.air.planToken, topic: 'outdoor', profile: { ...defaults, schedule: 'Fixed school pickup' } };
  assert.equal((await post('/api/explain', JSON.stringify({ ...body, planToken: 'changed' }))).status, 409);
  assert.equal((await post('/api/voice', JSON.stringify({ ...body, planToken: 'changed' }))).status, 409);
  assert.equal((await post('/api/explain', JSON.stringify({ ...body, profile: { ...body.profile, private: 'ignored' } }))).status, 400);
  assert.deepEqual(await (await post('/api/explain', JSON.stringify(body))).json(), { source: 'gemini', text: 'Keep school pickup short.' });
  const narration = await post('/api/voice', JSON.stringify(body));
  assert.equal(narration.headers.get('content-type'), 'audio/mpeg');
  assert.equal((await narration.arrayBuffer()).byteLength, mp3.length);
  assert.deepEqual(calls, { air: 2, gemini: 1, voice: 1 });
});
