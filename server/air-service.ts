import { areas, sampleAir, type Area, type CityAir, type LiveAir } from '../src/air.ts';
import { geocodeCity } from './geocode.ts';
import { ProviderMemo } from './memo.ts';
import { modelCity, openMeteoAir } from './open-meteo.ts';
import { googleAir, googleAirAt } from './providers.ts';

export class RequestLimitError extends Error {}

export function createAirService(env: NodeJS.ProcessEnv, request: typeof fetch, airAllowed: () => boolean) {
  const mapsKey = env.ENABLE_GOOGLE_AIR === 'true' ? env.GOOGLE_MAPS_API_KEY?.trim() : undefined;
  const useAirModel = !mapsKey && env.ENABLE_OPEN_METEO === 'true';
  const liveProvider = mapsKey ? 'google' : useAirModel ? 'open-meteo' : undefined;
  const modeledPresets = new ProviderMemo<LiveAir>(3, 300_000);
  const modeledCities = new ProviderMemo<CityAir | undefined>(32, 300_000);

  function claimAirRequest() {
    if (!airAllowed()) throw new RequestLimitError();
  }

  async function loadAir(area: Area, mode: unknown) {
    if (mode !== 'live') return sampleAir(area);
    try {
      if (mapsKey) {
        claimAirRequest();
        return await googleAir(area, mapsKey, Date.now(), request);
      }
      if (useAirModel) {
        return await modeledPresets.get(area, async () => {
          claimAirRequest();
          const { latitude, longitude } = areas[area];
          return openMeteoAir({ latitude, longitude }, Date.now(), request);
        });
      }
    } catch {
      // A failed live request uses the explicitly labeled sample view.
    }
    return { ...sampleAir(area), fallback: true };
  }

  async function loadCity(query: string): Promise<CityAir | undefined> {
    if (mapsKey) {
      claimAirRequest();
      const place = await geocodeCity(query, mapsKey, request);
      if (place) {
        const air = await googleAirAt(place.coordinates, mapsKey, Date.now(), request);
        return { locationName: place.locationName, air };
      }
      return;
    }
    return modeledCities.get(query.toLowerCase(), async () => {
      claimAirRequest();
      const place = await modelCity(query, request);
      if (!place) return;
      const air = await openMeteoAir(place.coordinates, Date.now(), request);
      return { locationName: place.locationName, air };
    }, Boolean);
  }

  return { liveProvider, loadAir, loadCity };
}
