import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Search } from 'lucide-react';
import type { CityAir, Reading } from './air.ts';

function isReading(value: unknown): value is Reading {
  if (!value || typeof value !== 'object') return false;
  const { at, aqi, pollutant, pm25 } = value as Partial<Reading>;
  return typeof at === 'string' && Number.isFinite(Date.parse(at))
    && typeof aqi === 'number' && Number.isInteger(aqi) && aqi >= 0 && aqi <= 500
    && (pollutant === undefined || typeof pollutant === 'string')
    && (pm25 === undefined || (typeof pm25 === 'number' && Number.isFinite(pm25) && pm25 >= 0));
}

function isCityAir(value: unknown): value is CityAir {
  if (!value || typeof value !== 'object') return false;
  const { locationName, air } = value as Partial<CityAir>;
  return typeof locationName === 'string' && Boolean(locationName.trim())
    && (air?.source === 'google' || air?.source === 'open-meteo') && isReading(air.current)
    && Array.isArray(air.forecast) && air.forecast.every(isReading);
}

export function CitySearch({ onResult }: { onResult: (result: CityAir) => void }) {
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const currentRequest = useRef<AbortController>(null);

  useEffect(() => () => currentRequest.current?.abort(), []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = query.trim();
    if (name.length < 2) {
      setStatus('Enter at least two characters for the city name.');
      return;
    }

    const controller = new AbortController();
    currentRequest.current?.abort();
    currentRequest.current = controller;
    setBusy(true);
    setStatus('Looking up live AQI…');
    try {
      const response = await fetch('/api/city', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: name }),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12_000)]),
      });
      const data: unknown = await response.json();
      if (controller.signal.aborted) return;
      if (!response.ok) {
        const error = data && typeof data === 'object' && 'error' in data ? data.error : undefined;
        setStatus(typeof error === 'string' ? error : 'Live AQI is unavailable. The existing view is unchanged.');
      } else if (isCityAir(data)) {
        onResult(data);
        setStatus(data.air.source === 'open-meteo'
          ? `Latest modeled US AQI for ${data.locationName}.`
          : `Live CPCB AQI for ${data.locationName}. Location and air data by Google Maps.`);
      } else {
        setStatus('Live AQI is unavailable. The existing view is unchanged.');
      }
    } catch {
      if (!controller.signal.aborted) setStatus('Live AQI is unavailable. The existing view is unchanged.');
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return (
    <form className="city-search card" aria-label="Search live AQI" onSubmit={(event) => void submit(event)}>
      <label htmlFor="city-query">Search an Indian city</label>
      <div className="city-search-fields">
        <input id="city-query" value={query} onChange={(event) => setQuery(event.currentTarget.value)}
          autoComplete="off" required minLength={2} maxLength={80} placeholder="e.g. Mumbai, Maharashtra" />
        <button className="secondary" type="submit" disabled={busy}><Search size={16} /> Get AQI</button>
      </div>
      <p role="status" className="city-search-status">{status}</p>
    </form>
  );
}
