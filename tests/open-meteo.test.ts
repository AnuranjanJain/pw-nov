import assert from 'node:assert/strict';
import test from 'node:test';
import { modelCity, openMeteoAir } from '../server/open-meteo.ts';
import { categoryForSource, defaults, illustrationBand, makePlan, communityBrief, type Air } from '../src/air.ts';

const now = Date.parse('2026-11-28T08:42:00Z');
const mumbai = { latitude: 19.07, longitude: 72.88 };

test('model city selection is scoped to Indian populated places with valid coordinates', async () => {
  const found = await modelCity('Mumbai, Maharashtra', async (input, options) => {
    const url = new URL(String(input));
    assert.equal(url.searchParams.get('countryCode'), 'IN');
    assert.equal(url.searchParams.get('name'), 'Mumbai, Maharashtra');
    assert.ok(!new Headers(options?.headers).has('Authorization'));
    return Response.json({ results: [
      { country_code: 'GB', feature_code: 'PPL', name: 'Other city', ...mumbai },
      { country_code: 'IN', feature_code: 'ADM1', name: 'Maharashtra', ...mumbai },
      { country_code: 'IN', feature_code: 'PPL', name: 'Broken', latitude: 500, longitude: 72 },
      { country_code: 'IN', feature_code: 'PPLA', name: 'Mumbai', admin1: 'Maharashtra', ...mumbai },
    ] });
  });
  assert.deepEqual(found, { locationName: 'Mumbai, Maharashtra', coordinates: mumbai });
  assert.equal(await modelCity('Unknown', async () => Response.json({})), undefined);
  await assert.rejects(modelCity('Mumbai', async () => new Response(null, { status: 429 })), /unavailable/);
});

test('current US AQI retains its PM₂.₅, and only valid upcoming forecasts are returned', async () => {
  const air = await openMeteoAir(mumbai, now, async (input) => {
    const url = new URL(String(input));
    assert.equal(url.searchParams.get('timezone'), 'GMT');
    assert.equal(url.searchParams.get('current'), 'us_aqi,pm2_5');
    return Response.json({
      current: { time: '2026-11-28T08:00', us_aqi: 151, pm2_5: 64.5 },
      hourly: {
        time: ['2026-11-28T08:00', '2026-11-28T10:00', '2026-11-28T09:00', '2026-11-28T09:00', '2026-11-28T11:00', 'bad'],
        us_aqi: [151, 150, 147, 147, null, 155],
      },
    });
  });
  assert.equal(air.source, 'open-meteo');
  assert.deepEqual(air.current, { at: '2026-11-28T08:00:00.000Z', aqi: 151, pm25: 64.5 });
  assert.deepEqual(air.forecast.map(({ aqi }) => aqi), [147, 150]);
});

test('unavailable or stale estimates are not presented as current', async () => {
  for (const time of ['2026-11-28T02:00', '2026-11-28T11:00', 'invalid']) {
    await assert.rejects(openMeteoAir(mumbai, now, async () => Response.json({
      current: { time, us_aqi: 150 },
    })), /No fresh/);
  }
});

test('AQI labels, recommendations, and shared briefs respect the source scale', () => {
  const modeled: Air = { source: 'open-meteo', current: { at: '2026-11-28T08:00:00Z', aqi: 151 }, forecast: [] };
  assert.equal(categoryForSource(151, 'open-meteo'), 'Unhealthy');
  assert.equal(categoryForSource(151, 'google'), 'Moderate');
  assert.equal(illustrationBand(151, 'open-meteo'), 'Poor');
  assert.equal(makePlan(defaults, modeled)[0].title, 'Move strenuous activity indoors');
  assert.equal(makePlan(defaults, { ...modeled, source: 'google' })[0].title, 'Check conditions before heading out');
  const text = communityBrief('Mumbai', modeled);
  assert.match(text, /US AQI 151 \(Unhealthy\)/);
  assert.match(text, /Open-Meteo and Copernicus CAMS/);
  assert.doesNotMatch(text, /CPCB/);
});
