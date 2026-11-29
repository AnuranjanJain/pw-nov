import type { Air, CityAir, Reading } from './air.ts';

export const maxPlanTokenLength = 1400;

function isReading(value: unknown): value is Reading {
  if (!value || typeof value !== 'object') return false;
  const { at, aqi, pollutant, pm25 } = value as Partial<Reading>;
  return typeof at === 'string' && Number.isFinite(Date.parse(at))
    && typeof aqi === 'number' && Number.isInteger(aqi) && aqi >= 0 && aqi <= 500
    && (pollutant === undefined || typeof pollutant === 'string')
    && (pm25 === undefined || (typeof pm25 === 'number' && Number.isFinite(pm25) && pm25 >= 0));
}

export function isAir(value: unknown): value is Air {
  if (!value || typeof value !== 'object') return false;
  const { source, current, forecast, fallback, planToken } = value as Partial<Air>;
  return (source === 'sample' || source === 'google' || source === 'open-meteo') && isReading(current)
    && Array.isArray(forecast) && forecast.length <= 6 && forecast.every(isReading)
    && (fallback === undefined || typeof fallback === 'boolean')
    && (planToken === undefined || (source !== 'sample' && typeof planToken === 'string' && planToken.length <= maxPlanTokenLength));
}

export function isCityAir(value: unknown): value is CityAir {
  if (!value || typeof value !== 'object') return false;
  const { locationName, air } = value as { locationName?: unknown; air?: unknown };
  return typeof locationName === 'string' && Boolean(locationName.trim()) && isAir(air) && air.source !== 'sample';
}
