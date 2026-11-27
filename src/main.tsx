import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Activity, CalendarClock, Check, ChevronDown, CircleHelp, CloudFog, Copy, House, Layers3, MapPin, Pause, Play, Sparkles, TrainFront, Wind } from 'lucide-react';
import { areas, bestWindow, category, choices, defaults, makePlan, sampleAir, time, topics, type Area, type Profile, type Topic } from './air.ts';
import { VoiceReadout } from './VoiceReadout.tsx';
import './style.css';

const icons = { outdoor: CalendarClock, indoor: House, travel: TrainFront };
const labels = { outdoor: 'Outdoor routine', indoor: 'Indoor air', travel: 'Greener travel' };
const date = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short' });
const buildings = [16, 28, 21, 46, 32, 25, 52, 35, 65, 39, 28, 44, 28, 20];

function Film() {
  const video = useRef<HTMLVideoElement>(null);
  const [enabled, setEnabled] = useState(false);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const data = (navigator as Navigator & { connection?: EventTarget & { saveData?: boolean } }).connection;
    const update = () => {
      const shouldPlay = !motion.matches && !data?.saveData;
      setEnabled(shouldPlay);
      if (!shouldPlay) setPlaying(false);
    };
    update();
    motion.addEventListener('change', update);
    data?.addEventListener('change', update);
    return () => { motion.removeEventListener('change', update); data?.removeEventListener('change', update); };
  }, []);
  return <div className="film">
    <img src="/delhi-dawn.webp" alt="" fetchPriority="high" />
    {enabled && <video ref={video} src="/delhi-dawn.mp4" muted autoPlay loop playsInline aria-hidden="true"
      onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onError={() => { setEnabled(false); setPlaying(false); }} />}
    <div className="film-shade" />
    {enabled && <button className="play" aria-label={playing ? 'Pause opening film' : 'Play opening film'} onClick={() => {
      if (!video.current) return;
      if (video.current.paused) void video.current.play().catch(() => setPlaying(false));
      else video.current.pause();
    }}>{playing ? <Pause size={16} /> : <Play size={16} />}</button>}
    <span className="film-caption"><MapPin size={15} /> DELHI, INDIA · WINTER DAWN</span>
  </div>;
}

function App() {
  const [area, setArea] = useState<Area>('delhi');
  const [profile, setProfile] = useState(defaults);
  const [air, setAir] = useState(() => sampleAir('delhi'));
  const [hour, setHour] = useState(0);
  const [flat, setFlat] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [liveAvailable, setLiveAvailable] = useState(false);
  const [geminiAvailable, setGeminiAvailable] = useState(false);
  const [voiceAvailable, setVoiceAvailable] = useState(false);
  const [voiceTopic, setVoiceTopic] = useState<Topic>();
  const [live, setLive] = useState(false);
  const [loadingAir, setLoadingAir] = useState(false);
  const [reply, setReply] = useState<{ source: string; text: string }>();
  const [pending, setPending] = useState<Topic>();
  const [copied, setCopied] = useState(false);
  const requestId = useRef(0);
  const selected = air.forecast[hour];
  const best = bestWindow(air);
  const plan = makePlan(profile, air);
  const checklist = `Saans · ${areas[area].name} · ${air.source === 'sample' ? 'Sample scenario' : 'Air quality checklist'}\n• Recheck local air conditions before outdoor activities.\n• Reduce indoor smoke from candles and incense.\n• Share a ride or use public transport where practical.`;

  function resetReply() {
    requestId.current++;
    setPending(undefined);
    setReply(undefined);
    setCopied(false);
    setVoiceTopic(undefined);
  }

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/config', { signal: controller.signal }).then((response) => response.json()).then((data) => {
      setLiveAvailable(data.liveAir === true);
      setGeminiAvailable(data.gemini === true);
      setVoiceAvailable(data.voice === true);
    }).catch(() => {});
    return () => controller.abort();
  }, []);
  useEffect(() => {
    if (!live) return;
    const controller = new AbortController();
    fetch(`/api/air?area=${area}&mode=live`, { signal: controller.signal })
      .then((response) => { if (!response.ok) throw new Error('Air request failed'); return response.json(); })
      .then((data) => { if (!controller.signal.aborted) { setAir(data); setHour(0); setLoadingAir(false); } })
      .catch(() => { if (!controller.signal.aborted) { setAir({ ...sampleAir(area), fallback: true }); setLoadingAir(false); } });
    return () => controller.abort();
  }, [area, live]);

  async function ask(topic: Topic) {
    const id = ++requestId.current;
    setVoiceTopic(topic);
    const action = plan.find((item) => item.id === topic)!;
    if (air.source === 'google' || !geminiAvailable) {
      setReply({ source: 'rules', text: `${action.body} ${action.impact} ${action.alternative}` });
      return;
    }
    setPending(topic);
    setReply(undefined);
    try {
      const response = await fetch('/api/explain', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic, area, profile }),
        signal: AbortSignal.timeout(18000),
      });
      if (!response.ok) throw new Error('Explanation unavailable');
      const data = await response.json();
      if (id === requestId.current) setReply(data);
    } catch {
      if (id === requestId.current) setReply({ source: 'rules', text: `${action.body} ${action.impact} ${action.alternative}` });
    } finally {
      if (id === requestId.current) setPending(undefined);
    }
  }

  function selectArea(value: Area) {
    resetReply();
    setArea(value);
    setAir(sampleAir(value));
    setHour(0);
    setLoadingAir(live);
  }

  return <>
    <a className="skip" href="#main">Skip to content</a>
    <header className="header"><div className="nav shell">
      <a href="#" className="brand"><span className="brand-icon"><Wind size={22} /></span> saans<span className="brand-dot">.</span></a>
      <nav aria-label="Main"><a href="#forecast">Forecast</a><a href="#plan">Daily plan</a><a href="#assistant">Ask Saans</a></nav>
      <label className="location"><MapPin size={16} /><span className="sr-only">Choose area</span><select value={area} onChange={(event) => selectArea(event.target.value as Area)}>{Object.entries(areas).map(([key, value]) => <option key={key} value={key}>{value.name}</option>)}</select><ChevronDown size={15} /></label>
    </div></header>
    <main id="main" className="shell" tabIndex={-1}>
      <section className="hero" aria-labelledby="hero-title">
        <Film />
        <div className="hero-content">
          <div className="eyebrow"><span /> {air.source === 'google' ? 'GOOGLE MAPS · LIVE AIR DATA' : 'DELHI-NCR · SAMPLE SCENARIO'}</div>
          <h1 id="hero-title">Plan around<br /> <em>the haze.</em></h1>
          <p>Your air quality companion for clearer choices on Delhi’s smoggiest days.</p>
          <a className="primary" href="#plan"><Layers3 size={18} /> Build my plan</a>
        </div>
        <div className="aqi glass" aria-live="polite">
          <div className="aqi-top"><CloudFog size={19} /><span>{air.source === 'sample' ? 'SAMPLE OUTDOOR AQI' : 'CURRENT OUTDOOR AQI'}</span></div>
          <div className="aqi-number">{air.current.aqi}</div>
          <strong className="severity"><span />{category(air.current.aqi)}</strong>
          <div className="aqi-footer"><span>India CPCB index</span>{air.current.pollutant && <span>{air.current.pollutant}</span>}</div>
          <small>{date.format(new Date(air.current.at))} · {time(air.current.at)} IST</small>
        </div>
      </section>
      {liveAvailable && <div className="source-control">
        <label><input type="checkbox" checked={live} onChange={(event) => {
          resetReply(); setLive(event.target.checked); setLoadingAir(event.target.checked); setAir(sampleAir(area)); setHour(0);
        }} /> Use live Google air data</label>
        <span role="status">{loadingAir ? 'Loading live air data…' : air.fallback ? 'Live air data unavailable. Showing sample data.' : air.source === 'google' ? 'Air quality data by Google Maps' : ''}</span>
      </div>}
      <section id="forecast" className="section" aria-labelledby="forecast-title">
        <div className="section-head"><div><div className="overline"><Activity size={15} /> AIR OUTLOOK</div><h2 id="forecast-title">How the air changes</h2></div><button className="secondary" aria-pressed={flat} onClick={() => setFlat(!flat)}><Layers3 size={16} /> 2D view</button></div>
        <div className="forecast card">
          <div className={`scene ${flat ? 'flat' : ''}`} style={{ '--haze': Math.min(0.8, (selected?.aqi ?? 100) / 500) } as React.CSSProperties}>
            <div aria-hidden="true" className="city">{buildings.map((height, index) => <i key={index} style={{ height: `${height}%` }} />)}</div>
            <div className="scene-reading" aria-live="polite">{selected ? <><span>{time(selected.at)} IST</span><strong>{selected.aqi} <small>AQI</small></strong><span>{category(selected.aqi)}</span></> : <strong>Forecast unavailable</strong>}</div>
          </div>
          <div className="timeline">
            <div className="timeline-head"><strong>{air.source === 'sample' ? 'Sample forecast' : 'Hourly forecast'}</strong><span>India CPCB · IST</span></div>
            {selected && <>
              <input type="range" min="0" max={air.forecast.length - 1} value={hour} onChange={(event) => setHour(Number(event.target.value))}
                aria-label="Forecast hour" aria-valuetext={`${time(selected.at)}, AQI ${selected.aqi}, ${category(selected.aqi)}`} />
              <div className="hours">{air.forecast.map((point, index) => <button key={point.at} aria-pressed={index === hour} onClick={() => setHour(index)}><span>{time(point.at).replace(':00', '')}</span><strong>{point.aqi}</strong></button>)}</div>
            </>}
            <p><CircleHelp size={16} /> {selected ? `${selected.aqi < air.current.aqi ? 'Lower than' : selected.aqi > air.current.aqi ? 'Higher than' : 'Matches'} the displayed AQI. ${best ? `Lowest shown at ${time(best.at)}. ` : ''}Recheck before heading out.` : 'Recheck conditions before heading out.'}</p>
          </div>
        </div>
      </section>
      <section id="plan" className="section" aria-labelledby="plan-title">
        <div className="section-head"><div><div className="overline"><CalendarClock size={15} /> DAILY ROUTINE</div><h2 id="plan-title">Your plan for today</h2></div></div>
        <div className="profile card">{Object.entries(choices).map(([key, options]) => {
          const field = key as keyof Profile;
          return <label key={field}><span>{{ household: 'Household', schedule: 'Schedule', activity: 'Activity time (IST)', commute: 'Commute', purifier: 'Indoor setup' }[field]}</span>
            <div className="select-wrap"><select value={profile[field]} onChange={(event) => {
              setProfile({ ...profile, [field]: event.target.value }); resetReply();
            }}>{options.map((option) => <option key={option}>{option}</option>)}</select><ChevronDown size={15} /></div>
          </label>;
        })}</div>
        <div className="actions" aria-live="polite">{plan.map((action) => {
          const Icon = icons[action.id];
          return <article className="action card" key={action.id}><div className="action-kind"><Icon size={20} />{labels[action.id]}</div>
            <h3>{action.title}</h3><p>{action.body}</p>
            <details><summary>Impact and alternatives</summary><p>{action.impact}</p><p>{action.alternative}</p></details>
          </article>;
        })}</div>
      </section>
      <section id="assistant" className="section assistant card" aria-labelledby="assistant-title">
        <div className="overline"><Sparkles size={16} /> PERSONAL GUIDANCE</div><h2 id="assistant-title">Ask Saans</h2>
        <p>{geminiAvailable && air.source === 'sample' ? 'Ask Gemini to explain a choice in your plan.' : 'Explore the choices in your current plan using Saans’s recommendation rules.'}</p>
        <div className="questions">{Object.entries(topics).map(([topic, question]) => <button className="secondary" key={topic} onClick={() => void ask(topic as Topic)} disabled={Boolean(pending) || loadingAir}>{question}</button>)}</div>
        {voiceAvailable && air.source === 'sample' && !loadingAir && <VoiceReadout
          key={JSON.stringify([area, profile, voiceTopic])} area={area} profile={profile} topic={voiceTopic ?? plan[0].id} />}
        <div aria-live="polite">{pending && <p>Preparing your explanation…</p>}{reply && <div className="reply"><strong>{reply.source === 'gemini' ? 'Explained by Gemini' : 'Rule-based explanation'}</strong><p>{reply.text}</p></div>}</div>
      </section>
      <section className="community"><div><h2>Share with your community</h2><p>Copy a simple checklist for neighbours or a school group.</p></div>
        <button className="secondary" onClick={() => void Promise.resolve().then(() => navigator.clipboard.writeText(checklist)).then(() => setCopied(true)).catch(() => {
          setCopied(false);
          document.getElementById('community-copy')?.setAttribute('open', '');
        })}>{copied ? <Check size={16} /> : <Copy size={16} />}{copied ? 'Checklist copied' : 'Copy checklist'}</button>
        <details id="community-copy"><summary>View checklist</summary><pre>{checklist}</pre></details>
      </section>
    </main>
    <footer className="shell footer"><span>Saans · Delhi-NCR</span><div><a href="/policies.html">Privacy and terms</a><a href="https://airquality.cpcb.gov.in/AQI_India/">CPCB air quality</a><a href="https://www.who.int/news-room/questions-and-answers/item/air-pollution-personal-interventions-and-risk-communication">WHO guidance</a><a href="https://www.epa.gov/indoor-air-quality-iaq/guide-air-cleaners-home">EPA indoor air guidance</a></div></footer>
  </>;
}

createRoot(document.getElementById('root')!).render(<App />);
