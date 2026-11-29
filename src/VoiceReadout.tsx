import { useEffect, useState } from 'react';
import { Volume2 } from 'lucide-react';
import type { Profile, Topic } from './air.ts';
import type { AssistantContext } from './AskSaans.tsx';

export function VoiceReadout({ context, profile, topic }: { context: AssistantContext; profile: Profile; topic: Topic }) {
  const [attempt, setAttempt] = useState(0);
  const [audioUrl, setAudioUrl] = useState<string>();
  const [error, setError] = useState<'unavailable' | 'expired'>();
  const area = 'area' in context ? context.area : undefined;
  const planToken = 'planToken' in context ? context.planToken : undefined;

  useEffect(() => {
    if (!attempt) return;
    const controller = new AbortController();
    let createdUrl: string | undefined;
    async function loadAudio() {
      try {
        const response = await fetch('/api/voice', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ area, planToken, profile, topic }),
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(18_000)]),
        });
        if (response.status === 409) {
          if (!controller.signal.aborted) setError('expired');
          return;
        }
        if (!response.ok) throw new Error('Voice request failed');
        const audio = await response.blob();
        if (!controller.signal.aborted) {
          createdUrl = URL.createObjectURL(audio);
          setAudioUrl(createdUrl);
        }
      } catch {
        if (!controller.signal.aborted) setError('unavailable');
      }
    }
    void loadAudio();
    return () => {
      controller.abort();
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [area, planToken, profile, topic, attempt]);

  if (audioUrl && !error) return <div className="voice-readout">
    <strong>Recommendation read by Vasudha</strong>
    <audio src={audioUrl} controls autoPlay preload="auto" aria-label="Vasudha recommendation audio" onError={() => setError('unavailable')} />
  </div>;

  if (error === 'expired') return <p role="status">Refresh the live reading to hear the recommendation.</p>;

  const loading = attempt > 0 && !error;
  return <div className="voice-readout">
    <button type="button" className="secondary" disabled={loading} onClick={() => {
      setAudioUrl(undefined);
      setError(undefined);
      setAttempt(attempt + 1);
    }}><Volume2 size={16} /> {loading ? 'Preparing audio…' : error ? 'Try Vasudha again' : 'Listen to the recommendation with Vasudha'}</button>
    <span role="status">{error ? 'Voice playback is unavailable. You can still read the recommendation.' : loading ? 'Generating Vasudha audio.' : ''}</span>
  </div>;
}
