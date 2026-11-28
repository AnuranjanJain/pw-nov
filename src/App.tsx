import { useEffect, useState } from 'react';
import { ChevronDown, MapPin, Wind } from 'lucide-react';
import { areas, defaults, makePlan, sampleAir, type Area } from './air.ts';
import { AskSaans } from './AskSaans.tsx';
import { CommunityBrief } from './CommunityBrief.tsx';
import { DailyPlan } from './DailyPlan.tsx';
import { Forecast } from './Forecast.tsx';
import { Hero } from './Hero.tsx';

type Features = { liveAir: boolean; gemini: boolean; voice: boolean };

export function App() {
  const [area, setArea] = useState<Area>('delhi');
  const [profile, setProfile] = useState(defaults);
  const [air, setAir] = useState(() => sampleAir('delhi'));
  const [hour, setHour] = useState(0);
  const [features, setFeatures] = useState<Features>({ liveAir: false, gemini: false, voice: false });
  const [live, setLive] = useState(false);
  const [loadingAir, setLoadingAir] = useState(false);
  const actions = makePlan(profile, air);

  function showSample(nextArea: Area, movingToLive: boolean) {
    setAir(sampleAir(nextArea));
    setHour(0);
    setLoadingAir(movingToLive);
  }

  useEffect(() => {
    const controller = new AbortController();
    async function loadFeatures() {
      try {
        const response = await fetch('/api/config', { signal: controller.signal });
        if (!response.ok) return;
        const data = await response.json();
        if (!controller.signal.aborted) {
          setFeatures({ liveAir: data.liveAir === true, gemini: data.gemini === true, voice: data.voice === true });
        }
      } catch {
        // Sample data, text recommendations, and the forecast work without the server.
      }
    }
    void loadFeatures();
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!live) return;
    const controller = new AbortController();
    async function fetchAir() {
      try {
        const response = await fetch(`/api/air?area=${area}&mode=live`, {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
        });
        if (!response.ok) throw new Error('Air request failed');
        const data = await response.json();
        if (!controller.signal.aborted) setAir(data);
      } catch {
        if (!controller.signal.aborted) setAir({ ...sampleAir(area), fallback: true });
      } finally {
        if (!controller.signal.aborted) {
          setHour(0);
          setLoadingAir(false);
        }
      }
    }
    void fetchAir();
    return () => controller.abort();
  }, [area, live]);

  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <header className="header">
        <div className="nav shell">
          <a href="#" className="brand"><span className="brand-icon"><Wind size={22} /></span> saans<span className="brand-dot">.</span></a>
          <nav aria-label="Main"><a href="#forecast">Forecast</a><a href="#plan">Daily plan</a><a href="#assistant">Ask Saans</a></nav>
          <label className="location">
            <MapPin size={16} />
            <span className="sr-only">Choose area</span>
            <select value={area} onChange={(event) => {
              const nextArea = event.currentTarget.value as Area;
              setArea(nextArea);
              showSample(nextArea, live);
            }}>
              {Object.entries(areas).map(([key, value]) => <option key={key} value={key}>{value.name}</option>)}
            </select>
            <ChevronDown size={15} />
          </label>
        </div>
      </header>
      <main id="main" className="shell" tabIndex={-1}>
        <Hero air={air} />
        {features.liveAir && (
          <div className="source-control">
            <label><input type="checkbox" checked={live} onChange={(event) => {
              const shouldUseLive = event.currentTarget.checked;
              setLive(shouldUseLive);
              showSample(area, shouldUseLive);
            }} /> Use live Google air data</label>
            <span role="status">
              {loadingAir ? 'Loading live air data…' : air.fallback ? 'Live air data unavailable. Showing sample data.' : air.source === 'google' ? 'Air quality data by Google Maps' : ''}
            </span>
          </div>
        )}
        <Forecast air={air} hour={hour} onHourChange={setHour} />
        <DailyPlan area={area} profile={profile} actions={actions} onProfileChange={setProfile} />
        <AskSaans
          key={JSON.stringify([area, profile, air.source, live])}
          actions={actions} area={area} profile={profile} loadingAir={loadingAir}
          canExplain={features.gemini && air.source === 'sample'}
          canSpeak={features.voice && air.source === 'sample'}
        />
        <CommunityBrief key={`${area}:${air.source}:${hour}`} area={area} air={air} selected={air.forecast[hour]} />
      </main>
      <footer className="shell footer">
        <span>Saans · Delhi-NCR</span>
        <div>
          <a href="/policies.html">Privacy and terms</a>
          <a href="https://airquality.cpcb.gov.in/AQI_India/">CPCB air quality</a>
          <a href="https://www.who.int/news-room/questions-and-answers/item/air-pollution-personal-interventions-and-risk-communication">WHO guidance</a>
          <a href="https://www.epa.gov/indoor-air-quality-iaq/guide-air-cleaners-home">EPA indoor air guidance</a>
        </div>
      </footer>
    </>
  );
}
