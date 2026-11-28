import { useEffect, useRef, useState } from 'react';
import { CloudFog, Layers3, Pause, Play } from 'lucide-react';
import { categoryForSource, illustrationBand, indexName, time, type Air } from './air.ts';
import { aqiBackgrounds } from './aqi-background.ts';

const date = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  day: 'numeric',
  month: 'short',
});

function Film({ band, label, intro }: { band: keyof typeof aqiBackgrounds; label: string; intro: boolean }) {
  const frame = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [canAnimate, setCanAnimate] = useState(false);
  const [inView, setInView] = useState(false);
  const [visibleTab, setVisibleTab] = useState(!document.hidden);
  const [loaded, setLoaded] = useState(false);
  const [pausedByUser, setPausedByUser] = useState(false);
  const [failed, setFailed] = useState(false);
  const [playing, setPlaying] = useState(false);
  const eligible = intro && canAnimate && !failed;
  const background = aqiBackgrounds[band];

  useEffect(() => {
    if (!intro) return;
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const connection = (navigator as Navigator & { connection?: EventTarget & { saveData?: boolean } }).connection;
    const update = () => setCanAnimate(!motion.matches && !connection?.saveData);
    const updateVisibility = () => setVisibleTab(!document.hidden);
    update();
    motion.addEventListener('change', update);
    connection?.addEventListener('change', update);
    document.addEventListener('visibilitychange', updateVisibility);

    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting));
    if (frame.current) observer.observe(frame.current);

    return () => {
      observer.disconnect();
      motion.removeEventListener('change', update);
      connection?.removeEventListener('change', update);
      document.removeEventListener('visibilitychange', updateVisibility);
    };
  }, [intro]);

  useEffect(() => {
    if (!eligible || !inView || !visibleTab || loaded) return;
    const load = () => setLoaded(true);
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(load, { timeout: 900 });
      return () => window.cancelIdleCallback(id);
    }
    const id = window.setTimeout(load, 150);
    return () => window.clearTimeout(id);
  }, [eligible, inView, loaded, visibleTab]);

  useEffect(() => {
    const player = video.current;
    if (!player) return;
    if (inView && eligible && visibleTab && !pausedByUser) {
      void player.play().catch(() => setPlaying(false));
    } else {
      player.pause();
    }
  }, [eligible, inView, loaded, pausedByUser, visibleTab]);

  function togglePlayback() {
    const player = video.current;
    if (!player) return;
    if (player.paused) {
      setPausedByUser(false);
      void player.play().catch(() => setPlaying(false));
    } else {
      setPausedByUser(true);
      player.pause();
    }
  }

  return (
    <div ref={frame} className="film">
      <picture>
        <source media="(max-width: 620px)" srcSet={background.mobile} />
        <img src={background.desktop} alt="" fetchPriority="high" />
      </picture>
      {eligible && loaded && (
        <video
          ref={video}
          src="/delhi-dawn.mp4"
          muted
          loop
          playsInline
          preload="none"
          aria-hidden="true"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onError={() => { setFailed(true); setPlaying(false); }}
        />
      )}
      <div className="film-shade" />
      {eligible && loaded && (
        <button className="play" aria-label={playing ? 'Pause opening film' : 'Play opening film'} onClick={togglePlayback}>
          {playing ? <Pause size={16} /> : <Play size={16} />}
        </button>
      )}
      <span className="film-caption"><Layers3 size={15} /> AQI ILLUSTRATION · {label.toUpperCase()}</span>
    </div>
  );
}

export function Hero({ air, locationName }: { air: Air; locationName: string }) {
  const { current, source } = air;
  const band = illustrationBand(current.aqi, source);
  const category = categoryForSource(current.aqi, source);
  const heading = {
    sample: 'DELHI-NCR · SAMPLE SCENARIO',
    google: 'GOOGLE MAPS · LIVE AIR DATA',
    'open-meteo': 'OPEN-METEO · LIVE MODEL ESTIMATE',
  }[source];
  const intro = source === 'sample' && locationName === 'New Delhi' && band === 'Very poor';
  return (
    <section className="hero" data-aqi-band={band} aria-labelledby="hero-title">
      <Film key={`${band}:${intro}`} band={band} label={category} intro={intro} />
      <div className="hero-content">
        <div className="eyebrow"><span /> {heading}</div>
        <h1 id="hero-title">Plan around<br /> <em>the haze.</em></h1>
        <p>{source === 'sample' ? 'Your air quality companion for clearer choices on Delhi’s smoggiest days.' : 'Plan outdoor activity, indoor air, and travel around the latest available air outlook.'}</p>
        <a className="primary" href="#plan"><Layers3 size={18} /> Build my plan</a>
      </div>
      <div className="aqi glass" aria-live="polite">
        <div className="aqi-top"><CloudFog size={19} /><span>{source === 'sample' ? 'SAMPLE OUTDOOR AQI' : source === 'open-meteo' ? 'MODELED OUTDOOR AQI' : 'CURRENT OUTDOOR AQI'}</span></div>
        <p className="aqi-location">{locationName}</p>
        <div className="aqi-number">{current.aqi}</div>
        <strong className="severity"><span />{category}</strong>
        <div className="aqi-footer"><span>{indexName(source)}</span>{current.pollutant && <span>{current.pollutant}</span>}</div>
        {current.pm25 !== undefined && <small>PM₂.₅: {current.pm25} µg/m³</small>}
        <small>{source === 'open-meteo' && 'Model time: '}{date.format(new Date(current.at))} · {time(current.at)} IST</small>
      </div>
    </section>
  );
}
