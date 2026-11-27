import assert from 'node:assert/strict';
import test from 'node:test';
import { speakWithVasudha } from '../server/voice.ts';

const mp3 = Buffer.alloc(160);
mp3.write('ID3');

test('Vasudha uses Gnani’s documented Timbre voice and returns binary MP3', async () => {
  const request: typeof fetch = async (url, init) => {
    assert.equal(url, 'https://api.vachana.ai/api/v1/tts/inference');
    assert.equal(new Headers(init?.headers).get('X-API-Key-ID'), 'fake-key');
    const input = JSON.parse(String(init?.body));
    assert.equal(input.model, 'timbre-v3.0');
    assert.equal(input.voice, 'Vasudha');
    assert.equal(input.language, 'en-IN');
    assert.equal(input.audio_config.container, 'mp3');
    assert.equal(input.text, 'Test recommendation.');
    return new Response(mp3, { headers: { 'Content-Type': 'audio/mpeg' } });
  };
  assert.deepEqual(await speakWithVasudha('Test recommendation.', 'fake-key', request), mp3);
});

test('rejects Gnani quota errors, non-audio, malformed MP3 and oversized audio', async () => {
  const call = (response: Response) => speakWithVasudha('Test recommendation.', 'fake-key', async () => response);
  await assert.rejects(call(new Response(null, { status: 429 })), /HTTP 429/);
  await assert.rejects(call(Response.json({ error: 'fake' })), /did not return MP3/);
  const headers = { 'Content-Type': 'audio/mpeg' };
  await assert.rejects(call(new Response('not an MP3', { headers })), /invalid MP3/);
  await assert.rejects(call(new Response(new Uint8Array(400_001), { headers })), /exceeds the demo limit/);
});
