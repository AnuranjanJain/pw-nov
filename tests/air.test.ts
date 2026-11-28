import assert from 'node:assert/strict';
import test from 'node:test';
import { communityBrief, bestWindow, category, defaults, makePlan, sampleAir, time } from '../src/air.ts';
import { explain, googleAir } from '../server/providers.ts';

test('CPCB category boundaries and India-local date formatting', () => {
  assert.deepEqual([0, 50, 51, 100, 101, 200, 201, 300, 301, 400, 401, 500].map(category), [
    'Good', 'Good', 'Satisfactory', 'Satisfactory', 'Moderate', 'Moderate', 'Poor', 'Poor', 'Very poor', 'Very poor', 'Severe', 'Severe',
  ]);
  assert.equal(time('2025-01-15T02:30:00Z'), '8:00 AM');
});

test('household context changes priorities and makes fixed pickup actionable', () => {
  const air = sampleAir('delhi');
  const sensitive = { ...defaults, household: 'Child or sensitive household' } as const;
  assert.equal(makePlan(defaults, air)[0].id, 'outdoor');
  assert.equal(makePlan(sensitive, air)[0].id, 'indoor');
  const plan = makePlan({ ...sensitive, schedule: 'Fixed school pickup', purifier: 'No purifier', commute: 'Walk or cycle' }, air);
  assert.equal(plan[0].title, 'Keep school pickup short');
  assert.match(plan[1].title, /indoor smoke/);
  assert.match(plan[2].body, /transit/);
  assert.notEqual(makePlan(defaults, air)[0].alternative, makePlan({ ...defaults, activity: 'Morning' }, air)[0].alternative);
});

test('missing, higher, and severe forecast windows do not suggest a safe time', () => {
  const air = sampleAir('delhi');
  assert.equal(bestWindow({ ...air, forecast: [] }), undefined);
  assert.equal(bestWindow({ ...air, forecast: [{ ...air.current, aqi: 450 }] }), undefined);
  assert.doesNotMatch(makePlan(defaults, { ...air, current: { ...air.current, aqi: 450 } })[0].alternative, /forecast/);
});

test('Google Air accepts fresh CPCB data and handles missing or stale data', async () => {
  const now = Date.parse('2026-11-27T12:15:00Z');
  const fetchWith = (time: string, code = 'ind_cpcb'): typeof fetch => async (url) => String(url).includes('forecast')
    ? new Response(null, { status: 503 })
    : Response.json({ dateTime: time, indexes: [{ code, aqi: 312, dominantPollutant: 'pm25' }] });
  const air = await googleAir('delhi', 'test', now, fetchWith('2026-11-27T12:00:00Z'));
  assert.equal(air.current.pollutant, 'PM₂.₅');
  assert.deepEqual(air.forecast, []);
  await assert.rejects(googleAir('delhi', 'test', now, fetchWith('2026-11-27T09:00:00Z')));
  await assert.rejects(googleAir('delhi', 'test', now, fetchWith('2026-11-27T12:00:00Z', 'uaqi')));
});

test('Gemini returns validated explanations and falls back on provider failures', async () => {
  const action = makePlan(defaults, sampleAir('delhi'))[0];
  const bad: typeof fetch[] = [
    async () => { throw new DOMException('Timed out', 'TimeoutError'); },
    async () => new Response(null, { status: 429 }),
    async () => Response.json({ candidates: [{ content: { parts: [{ text: '{"text": 8}' }] } }] }),
  ];
  for (const request of bad) assert.equal((await explain(action, 'outdoor', 'test', 'model', request)).source, 'rules');
  const request: typeof fetch = async (_url, init) => {
    assert.doesNotMatch(String(init?.body), /Gurugram|New Delhi|household":|commute":/);
    return Response.json({ candidates: [{ content: { parts: [{ text: '{"text":"Exercise indoors while pollution is elevated."}' }] } }] });
  };
  assert.equal((await explain(action, 'outdoor', 'test', 'model', request)).source, 'gemini');
});

test('community brief includes the selected forecast without receiving household choices', () => {
  const air = sampleAir('delhi');
  const text = communityBrief('New Delhi', air, air.forecast[3]);
  assert.match(text, /New Delhi · Sample scenario/);
  assert.match(text, /India CPCB AQI 342/);
  assert.match(text, /4:00 PM IST: AQI 237/);
  assert.doesNotMatch(text, /sensitive|purifier|school pickup/);
  assert.doesNotMatch(communityBrief('New Delhi', air), /Forecast for/);
});

test('the severe Noida scenario moves optional activity indoors while preserving fixed school pickup', () => {
  const air = sampleAir('noida');
  assert.equal(category(air.current.aqi), 'Severe');
  const flexible = makePlan(defaults, air)[0];
  assert.equal(flexible.title, 'Move nonessential outdoor activity indoors');
  assert.doesNotMatch(flexible.alternative, /forecast reading/);
  const fixed = makePlan({ ...defaults, schedule: 'Fixed school pickup' }, air)[0];
  assert.equal(fixed.title, 'Keep school pickup short');
  assert.match(fixed.body, /wait indoors/);
});
