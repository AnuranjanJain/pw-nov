import type { LiveAir, Reading } from '../src/air.ts';
import type { Coordinates } from './geocode.ts';

const hour = 3_600_000;

async function getData(url: URL, request: typeof fetch): Promise<unknown> {
  const response = await request(url, { signal: AbortSignal.timeout(4500), redirect: 'error' });
  if (!response.ok) throw new Error('Open-Meteo data unavailable');
  return response.json();
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown> : undefined;
}

function coordinates(latitude: unknown, longitude: unknown): Coordinates | undefined {
  if (typeof latitude !== 'number' || typeof longitude !== 'number'
    || !Number.isFinite(latitude) || !Number.isFinite(longitude)
    || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return;
  return { latitude, longitude };
}

export async function modelCity(query: string, request = fetch) {
  const url = new URL('https://geocoding-api.open-meteo.com/v1/search');
  url.search = new URLSearchParams({ name: query, countryCode: 'IN', count: '8', language: 'en' }).toString();
  const data = record(await getData(url, request));
  if (!data || data.error) throw new Error('Open-Meteo city search unavailable');
  if (!Array.isArray(data.results)) return;

  for (const entry of data.results) {
    const place = record(entry);
    if (!place || place.country_code !== 'IN' || typeof place.name !== 'string'
      || !place.name.trim() || place.name.length > 100
      || typeof place.feature_code !== 'string' || !place.feature_code.startsWith('PPL')) continue;
    const location = coordinates(place.latitude, place.longitude);
    if (!location) continue;
    const state = typeof place.admin1 === 'string' && place.admin1.length <= 100 ? place.admin1.trim() : '';
    const name = place.name.trim();
    return { locationName: state && state !== name ? `${name}, ${state}` : name, coordinates: location };
  }
}

function reading(time: unknown, value: unknown): Reading | undefined {
  // Response timestamps use GMT without an offset, as requested by the adapter.
  if (typeof time !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(time)
    || typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 500) return;
  const instant = Date.parse(`${time}Z`);
  if (Number.isFinite(instant)) return { at: new Date(instant).toISOString(), aqi: value };
}

export async function openMeteoAir(location: Coordinates, now = Date.now(), request = fetch): Promise<LiveAir> {
  const url = new URL('https://air-quality-api.open-meteo.com/v1/air-quality');
  url.search = new URLSearchParams({
    latitude: String(location.latitude), longitude: String(location.longitude),
    current: 'us_aqi,pm2_5', hourly: 'us_aqi', forecast_days: '2', timezone: 'GMT',
  }).toString();

  const data = record(await getData(url, request));
  const conditions = record(data?.current);
  const current = reading(conditions?.time, conditions?.us_aqi);
  const observedAt = current ? Date.parse(current.at) : NaN;
  if (!current || observedAt < now - 3 * hour || observedAt > now + 15 * 60_000) {
    throw new Error('No fresh Open-Meteo reading');
  }

  const pm25 = conditions?.pm2_5;
  if (typeof pm25 === 'number' && Number.isFinite(pm25) && pm25 >= 0) current.pm25 = pm25;

  const hours = record(data?.hourly);
  const values = Array.isArray(hours?.us_aqi) ? hours.us_aqi : [];
  const times = Array.isArray(hours?.time) ? hours.time : [];
  const forecast = times
    .map((time, index) => reading(time, values[index]))
    .filter((item): item is Reading => {
      if (!item) return false;
      const instant = Date.parse(item.at);
      return instant > now && instant <= now + 24 * hour;
    })
    .sort((a, b) => a.at.localeCompare(b.at))
    .filter((item, index, items) => !index || items[index - 1].at !== item.at)
    .slice(0, 6);

  return { current, forecast, source: 'open-meteo' };
}
