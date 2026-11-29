import assert from 'node:assert/strict';
import test from 'node:test';
import { isAir, isCityAir } from '../src/air-response.ts';
import { sampleAir } from '../src/air.ts';

test('both dashboard entry points reject malformed air data before rendering', () => {
  const sample = sampleAir('delhi');
  const live = { ...sample, source: 'open-meteo', planToken: 'test-token' };
  const locationName = 'Noida, Uttar Pradesh';
  assert.ok(isAir(sample));
  assert.ok(isCityAir({ locationName, air: live }));
  assert.equal(isCityAir({ locationName, air: sample }), false);
  assert.equal(isCityAir({ locationName: '', air: live }), false);
  for (const air of [
    null,
    { ...live, source: 'unknown' },
    { ...live, current: { ...live.current, at: 'invalid' } },
    { ...live, current: { ...live.current, aqi: 600 } },
    { ...live, current: { ...live.current, pm25: -4 } },
    { ...live, current: { ...live.current, pollutant: 5 } },
    { ...live, forecast: [null] },
    { ...live, forecast: Array(7).fill(live.current) },
    { ...live, fallback: 'yes' },
    { ...live, planToken: 'x'.repeat(1401) },
    { ...sample, planToken: 'test-token' },
  ]) assert.equal(isAir(air), false);
});
