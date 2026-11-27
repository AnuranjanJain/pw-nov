import { Buffer } from 'node:buffer';

const maxAudioBytes = 400_000;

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
      audio_config: { container: 'mp3', bitrate: '64k', sample_rate: 24_000, num_channels: 1 },
    }),
  });
  if (!response.ok) throw new Error(`Gnani returned HTTP ${response.status}`);

  const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  const reader = response.body?.getReader();
  if (!reader || type !== 'audio/mpeg') {
    await reader?.cancel();
    throw new Error('Gnani did not return MP3 audio');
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
  const hasId3 = audio.toString('ascii', 0, 3) === 'ID3';
  const hasFrameSync = audio[0] === 0xff && (audio[1] & 0xe0) === 0xe0;
  if (audio.length < 128 || (!hasId3 && !hasFrameSync)) {
    throw new Error('Gnani returned an invalid MP3 file');
  }
  return audio;
}
