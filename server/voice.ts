import { Buffer } from 'node:buffer';

const maxAudioBytes = 1_000_000;

export async function speakWithVasudha(text: string, key: string, request = fetch): Promise<Buffer> {
  const response = await request('https://api.vachana.ai/api/v1/tts/inference', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-API-Key-ID': key },
    signal: AbortSignal.timeout(15_000),
    redirect: 'error',
    body: JSON.stringify({
      model: 'timbre-v3.0',
      voice: 'Vasudha',
      language: 'en-IN',
      text,
      audio_config: { encoding: 'linear_pcm', container: 'wav', sample_rate: 16_000, num_channels: 1, sample_width: 2 },
    }),
  });
  if (!response.ok) throw new Error(`Gnani returned HTTP ${response.status}`);

  const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  const reader = response.body?.getReader();
  if (!reader || !['audio/wav', 'audio/x-wav', 'audio/wave'].includes(type ?? '')) {
    await reader?.cancel();
    throw new Error('Gnani did not return WAV audio');
  }

  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxAudioBytes) {
        await reader.cancel();
        throw new Error('Gnani audio exceeds the demo limit');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const audio = Buffer.concat(chunks, bytes);
  if (audio.length <= 44 || audio.toString('ascii', 0, 4) !== 'RIFF' || audio.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error('Gnani returned an invalid WAV file');
  }
  return audio;
}
