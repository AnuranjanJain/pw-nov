import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { defaults } from '../src/air.ts';

test('the running API handles an unconfigured demo and rejects malformed requests', async (t) => {
  const server = spawn(process.execPath, ['server/index.ts'], {
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PORT: '0', HOST: '127.0.0.1', GEMINI_API_KEY: '', GNANI_API_KEY: '', SAANS_RELEASE_COMMIT: '', ENABLE_GOOGLE_AIR: 'false' },
  });
  t.after(async () => {
    if (server.exitCode === null && server.signalCode === null) {
      const exited = once(server, 'exit');
      server.kill();
      await exited;
    }
  });
  let output = '';
  server.stdout.on('data', (chunk) => { output += chunk; });
  server.stderr.on('data', (chunk) => { output += chunk; });
  for (let index = 0; index < 100 && !output.includes('listening on port'); index++) await delay(30);
  const port = /listening on port (\d+)/.exec(output)?.[1];
  assert.ok(port, output || 'Server did not announce a loopback port');

  const base = `http://127.0.0.1:${port}`;
  const config = await fetch(`${base}/api/config`);
  assert.deepEqual(await config.json(), { liveAir: false, gemini: false, voice: false });
  assert.equal(config.headers.get('cache-control'), 'no-store');

  const air = await fetch(`${base}/api/air?area=noida&mode=live`);
  const data = await air.json();
  assert.equal(data.source, 'sample');
  assert.equal(data.fallback, true);
  assert.equal(data.current.aqi, 385);

  const submit = (body: string) => fetch(`${base}/api/explain`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body,
  });
  const answer = await submit(JSON.stringify({ area: 'delhi', profile: defaults, topic: 'indoor' }));
  assert.equal((await answer.json()).source, 'rules');
  await (await submit('{"broken"')).json().then((error) => assert.equal(error.error, 'Invalid JSON body'));
  assert.equal((await submit(JSON.stringify({ topic: 'constructor' }))).status, 400);
  assert.equal((await submit(JSON.stringify({ padding: 'x'.repeat(3000) }))).status, 413);

  const voice = (body: object) => fetch(`${base}/api/voice`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  assert.equal((await voice({ text: 'Arbitrary speech request' })).status, 400);
  assert.equal((await voice({ area: 'delhi', profile: defaults, topic: 'indoor' })).status, 503);
});
