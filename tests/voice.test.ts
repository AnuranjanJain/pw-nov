import assert from 'node:assert/strict';
import test from 'node:test';
import { speakWithVasudha } from '../server/voice.ts';

const wav = Buffer.alloc(80);
wav.write('RIFF');
wav.write('WAVE', 8);

test('Vasudha uses Gnani’s documented Timbre voice and returns binary WAV', async () => {
  const request: typeof fetch = async (url, init) => {
    assert.equal(url, 'https://api.vachana.ai/api/v1/tts/inference');
    assert.equal(new Headers(init?.headers).get('X-API-Key-ID'), 'fake-key');
    const input = JSON.parse(String(init?.body));
    assert.equal(input.model, 'timbre-v3.0');
    assert.equal(input.voice, 'Vasudha');
    assert.equal(input.language, 'en-IN');
    assert.equal(input.audio_config.container, 'wav');
    assert.equal(input.text, 'Test recommendation.');
    return new Response(wav, { headers: { 'Content-Type': 'audio/wav' } });
  };
  assert.deepEqual(await speakWithVasudha('Test recommendation.', 'fake-key', request), wav);
});

test('rejects Gnani quota errors, non-audio, malformed WAV and oversized audio', async () => {
  const call = (response: Response) => speakWithVasudha('Test recommendation.', 'fake-key', async () => response);
  await assert.rejects(call(new Response(null, { status: 429 })), /HTTP 429/);
  await assert.rejects(call(Response.json({ error: 'fake' })), /did not return WAV/);
  const headers = { 'Content-Type': 'audio/wav' };
  await assert.rejects(call(new Response('not a WAV', { headers })), /invalid WAV/);
  await assert.rejects(call(new Response(new Uint8Array(1_000_001), { headers })), /exceeds the demo limit/);
});
