export type Coordinates = { latitude: number; longitude: number };
type GeocodedCity = { locationName: string; coordinates: Coordinates };

export class GeocodingError extends Error {
  readonly code: 'configuration' | 'upstream';

  constructor(code: GeocodingError['code']) {
    super(code === 'configuration' ? 'Google Maps configuration rejected the request' : 'Google city search failed');
    this.code = code;
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

export function cityQuery(body: unknown): string | undefined {
  if (!isObject(body) || Object.keys(body).length !== 1 || !Object.hasOwn(body, 'query') || typeof body.query !== 'string') return;
  const query = body.query.trim().replace(/\s+/gu, ' ');
  if (query.length < 2 || query.length > 80) return;
  const parts = query.split(',').map((part) => part.trim());
  if (parts.length > 2 || parts.some((part) => !/^\p{L}[\p{L}\p{M}\p{Zs}.'’\-]*$/u.test(part))) return;
  return parts.join(', ');
}

function component(result: Record<string, unknown>, kind: string, field: 'long_name' | 'short_name') {
  if (!Array.isArray(result.address_components)) return;
  const entry = result.address_components.find((item: unknown) =>
    isObject(item) && Array.isArray(item.types) && item.types.includes(kind));
  const text: unknown = entry?.[field];
  return typeof text === 'string' && text.trim() && text.length <= 100 ? text.trim() : undefined;
}

function readCity(result: unknown): GeocodedCity | undefined {
  if (!isObject(result) || result.partial_match === true || !Array.isArray(result.types)) return;
  const cityType = result.types.find((type) => type === 'locality' || type === 'postal_town');
  if (!cityType || component(result, 'country', 'short_name') !== 'IN') return;
  const name = component(result, cityType, 'long_name');
  const state = component(result, 'administrative_area_level_1', 'long_name');
  if (!name || !isObject(result.geometry) || !isObject(result.geometry.location)) return;
  const { lat, lng } = result.geometry.location;
  if (typeof lat !== 'number' || typeof lng !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lng)
    || Math.abs(lat) > 90 || Math.abs(lng) > 180) return;
  return {
    locationName: state && state !== name ? `${name}, ${state}` : name,
    coordinates: { latitude: lat, longitude: lng },
  };
}

export async function geocodeCity(query: string, key: string, request = fetch): Promise<GeocodedCity | undefined> {
  const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
  url.search = new URLSearchParams({ address: query, components: 'country:IN', region: 'in', language: 'en', key }).toString();
  const response = await request(url, { signal: AbortSignal.timeout(4500), redirect: 'error' });
  if (response.status === 401 || response.status === 403) throw new GeocodingError('configuration');
  if (!response.ok) throw new GeocodingError('upstream');
  const data: unknown = await response.json();
  if (!isObject(data)) throw new GeocodingError('upstream');
  if (data.status === 'ZERO_RESULTS') return;
  if (data.status === 'REQUEST_DENIED') throw new GeocodingError('configuration');
  if (data.status !== 'OK' || !Array.isArray(data.results)) throw new GeocodingError('upstream');
  for (const candidate of data.results) {
    const city = readCity(candidate);
    if (city) return city;
  }
}
