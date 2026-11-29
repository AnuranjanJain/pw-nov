import assert from 'node:assert/strict';
import test from 'node:test';
import { createPlanContext } from '../server/plan-context.ts';
import { defaults, makePlan, sampleAir, type LiveAir } from '../src/air.ts';

const now = Date.parse('2026-11-28T07:00:00Z');
const air: LiveAir = {
  source: 'open-meteo',
  current: { at: new Date(now).toISOString(), aqi: 175 },
  forecast: [{ at: '2026-11-28T13:30:00Z', aqi: 140 }],
};

test('separate functions can verify a provider snapshot without sharing a cache', () => {
  const { planToken } = createPlanContext('test-secret').attach(air, now);
  assert.ok(planToken);
  const verify = createPlanContext('test-secret');
  assert.deepEqual(verify.read(planToken, now), air);
  assert.equal(verify.read(planToken, now + 15 * 60_000), undefined);
  assert.equal(verify.read(planToken.replace(/^./, 'x'), now), undefined);
  assert.equal(verify.read('not-a-token', now), undefined);
  assert.equal(verify.read('a'.repeat(1500), now), undefined);
  assert.equal(createPlanContext('other-secret').read(planToken, now), undefined);
  assert.equal(createPlanContext().read(planToken, now), undefined);
});

test('sample, stale, or disabled provider data does not receive a token', () => {
  const context = createPlanContext('test-secret');
  for (const source of ['google', 'open-meteo'] as const) {
    const stale = { ...air, source, current: { ...air.current, at: '2026-11-28T02:00:00Z' } };
    assert.equal(context.attach(stale, now).planToken, undefined);
  }
  assert.equal(context.attach(sampleAir('delhi'), now).planToken, undefined);
  assert.equal(createPlanContext().attach(air, now).planToken, undefined);
});

test('outdoor advice distinguishes forecasts outside a selected period', () => {
  const outdoor = (profile = defaults) => makePlan(profile, air).find((action) => action.id === 'outdoor');
  assert.match(outdoor()?.alternative ?? '', /No forecast is available for your selected afternoon period.*7:00 PM.*outside that period/);
  assert.match(outdoor({ ...defaults, activity: 'Evening' })?.alternative ?? '', /7:00 PM has a lower forecast/);
  assert.doesNotMatch(outdoor({ ...defaults, schedule: 'Fixed school pickup' })?.alternative ?? '', /7:00 PM/);
});
