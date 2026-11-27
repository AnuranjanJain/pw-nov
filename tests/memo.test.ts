import assert from 'node:assert/strict';
import test from 'node:test';
import { ProviderMemo } from '../server/memo.ts';

test('concurrent identical inputs share one upstream request and reuse the result until expiry', async () => {
  let clock = 0;
  let calls = 0;
  const cache = new ProviderMemo<string>(2, 1_000, () => clock);
  const load = async () => `result-${++calls}`;
  assert.deepEqual(await Promise.all([cache.get('a', load), cache.get('a', load)]), ['result-1', 'result-1']);
  assert.equal(await cache.get('a', load), 'result-1');
  clock = 1_001;
  assert.equal(await cache.get('a', load), 'result-2');
  assert.equal(calls, 2);
});

test('the least recently used result is evicted and failed loads can be retried', async () => {
  const cache = new ProviderMemo<string>(2, 1_000);
  await cache.get('a', async () => 'first a');
  await cache.get('b', async () => 'first b');
  await cache.get('a', async () => 'unreachable');
  await cache.get('c', async () => 'first c');
  assert.equal(await cache.get('b', async () => 'fresh b'), 'fresh b');
  await assert.rejects(cache.get('d', async () => { throw new Error('provider down'); }), /provider down/);
  assert.equal(await cache.get('d', async () => 'fallback', (result) => result !== 'fallback'), 'fallback');
  assert.equal(await cache.get('d', async () => 'provider recovered'), 'provider recovered');
});
