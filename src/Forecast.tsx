import { useState } from 'react';
import { Activity, CircleHelp, Layers3 } from 'lucide-react';
import { bestWindow, categoryForSource, indexName, riskBand, time, type Air } from './air.ts';

const buildings = Array.from({ length: 14 }, (_, index) => index);

function describeHour(air: Air, aqi: number) {
  const difference = aqi - air.current.aqi;
  const comparison = difference === 0
    ? 'Same AQI as the displayed reading.'
    : `${Math.abs(difference)} AQI points ${difference < 0 ? 'lower' : 'higher'} than the displayed reading.`;
  const best = bestWindow(air);
  return `${comparison} ${best ? `Lowest shown at ${time(best.at)}. ` : ''}Recheck before heading out.`;
}

export function Forecast({ air, hour, onHourChange }: { air: Air; hour: number; onHourChange: (hour: number) => void }) {
  const [flat, setFlat] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const selected = air.forecast[hour];
  const haze = riskBand(selected?.aqi ?? 0, air.source);

  return (
    <section id="forecast" className="section" aria-labelledby="forecast-title">
      <div className="section-head">
        <div>
          <div className="overline"><Activity size={15} /> AIR OUTLOOK</div>
          <h2 id="forecast-title">How the air changes</h2>
        </div>
        <button className="secondary" aria-pressed={flat} onClick={() => setFlat(!flat)}><Layers3 size={16} /> 2D view</button>
      </div>
      <div className="forecast card">
        <div className={`scene ${flat ? 'flat' : ''}`} data-haze={haze}>
          {!flat && <div aria-hidden="true" className="city">{buildings.map((index) => <i key={index} />)}</div>}
          <div className="scene-reading" aria-live="polite">
            {selected
              ? <><span>{time(selected.at)} IST</span><strong>{selected.aqi} <small>AQI</small></strong><span>{categoryForSource(selected.aqi, air.source)}</span></>
              : <strong>Forecast unavailable</strong>}
          </div>
        </div>
        <div className="timeline">
          <div className="timeline-head"><strong>{air.source === 'sample' ? 'Sample forecast' : 'Hourly forecast'}</strong><span>{indexName(air.source)} · IST</span></div>
          {selected && (
            <>
              <input
                type="range" min="0" max={air.forecast.length - 1} value={hour}
                onChange={(event) => onHourChange(Number(event.target.value))}
                aria-label="Forecast hour" aria-valuetext={`${time(selected.at)}, AQI ${selected.aqi}, ${categoryForSource(selected.aqi, air.source)}`}
              />
              <div className="hours">
                {air.forecast.map((point, index) => (
                  <button key={point.at} aria-pressed={index === hour} onClick={() => onHourChange(index)}>
                    <span>{time(point.at).replace(':00', '')}</span><strong>{point.aqi}</strong>
                  </button>
                ))}
              </div>
            </>
          )}
          <p><CircleHelp size={16} /> {selected ? describeHour(air, selected.aqi) : 'Recheck conditions before heading out.'}</p>
        </div>
      </div>
    </section>
  );
}
