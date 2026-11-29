import { useEffect, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { topics, type Action, type Area, type Profile, type Topic } from './air.ts';
import { VoiceReadout } from './VoiceReadout.tsx';

type Reply = { source: 'rules' | 'gemini'; text: string };
export type AssistantContext = { area: Area } | { planToken: string };

function rulesReply(action: Action): Reply {
  return { source: 'rules', text: `${action.body} ${action.impact} ${action.alternative}` };
}

function isReply(value: unknown): value is Reply {
  if (!value || typeof value !== 'object') return false;
  const { source, text } = value as Partial<Reply>;
  return (source === 'gemini' || source === 'rules') && typeof text === 'string' && Boolean(text.trim());
}

export function AskSaans({ actions, context, profile, canExplain, canSpeak, loadingAir }: {
  actions: Action[];
  context?: AssistantContext;
  profile: Profile;
  canExplain: boolean;
  canSpeak: boolean;
  loadingAir: boolean;
}) {
  const [reply, setReply] = useState<Reply>();
  const [pending, setPending] = useState(false);
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const [selectedTopic, setSelectedTopic] = useState(actions[0].id);
  const request = useRef<AbortController>(null);
  useEffect(() => () => request.current?.abort(), []);

  async function ask(topic: Topic) {
    const action = actions.find((item) => item.id === topic);
    if (!action) return;
    setSelectedTopic(topic);
    if (!canExplain || !context || needsRefresh) {
      setReply(rulesReply(action));
      return;
    }

    const controller = new AbortController();
    request.current?.abort();
    request.current = controller;
    setPending(true);
    setReply(undefined);
    try {
      const response = await fetch('/api/explain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...context, topic, profile }),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(18_000)]),
      });
      if (response.status === 409 && !controller.signal.aborted) setNeedsRefresh(true);
      if (!response.ok) throw new Error('Explanation unavailable');
      const data: unknown = await response.json();
      if (!isReply(data)) throw new Error('Invalid explanation');
      if (!controller.signal.aborted) setReply(data);
    } catch {
      if (!controller.signal.aborted) setReply(rulesReply(action));
    } finally {
      if (!controller.signal.aborted) setPending(false);
    }
  }

  return (
    <section id="assistant" className="section assistant card" aria-labelledby="assistant-title">
      <div className="overline"><Sparkles size={16} /> PERSONAL GUIDANCE</div>
      <h2 id="assistant-title">Ask Saans</h2>
      <p>{canExplain && context ? 'Ask Gemini to explain a choice in your plan.' : 'Explore the choices in your current plan using Saans’s recommendation rules.'}</p>
      <div className="questions">
        {(Object.keys(topics) as Topic[]).map((topic) => (
          <button className="secondary" key={topic} onClick={() => void ask(topic)} disabled={pending || loadingAir}>
            {topics[topic]}
          </button>
        ))}
      </div>
      {canSpeak && context && !loadingAir && <VoiceReadout key={selectedTopic} context={context} profile={profile} topic={selectedTopic} />}
      <div aria-live="polite">
        {pending && <p>Preparing your explanation…</p>}
        {needsRefresh && <p>Refresh the live reading to get a new Gemini explanation.</p>}
        {reply && (
          <div className="reply">
            <strong>{reply.source === 'gemini' ? 'Explained by Gemini' : 'Rule-based explanation'}</strong>
            <p>{reply.text}</p>
          </div>
        )}
      </div>
    </section>
  );
}
