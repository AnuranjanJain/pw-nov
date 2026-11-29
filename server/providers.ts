import { areas, type Action, type LiveAir, type Area, type Reading, type Topic, topics } from '../src/air.ts';
import type { Coordinates } from './geocode.ts';

function readIndex(input: unknown): Reading | undefined {
  if (!input || typeof input !== 'object') return;
  const value = input as { dateTime?: unknown; indexes?: { code?: string; aqi?: number; dominantPollutant?: string }[] };
  const index = Array.isArray(value.indexes) && value.indexes.find((item) => item?.code === 'ind_cpcb');
  if (!index || typeof index.aqi !== 'number' || !Number.isInteger(index.aqi) || index.aqi < 0 || index.aqi > 500) return;
  if (typeof value.dateTime !== 'string' || !Number.isFinite(Date.parse(value.dateTime))) return;
  const pollutants: Record<string, string> = { pm25: 'PM₂.₅', pm10: 'PM₁₀', no2: 'NO₂', o3: 'O₃', so2: 'SO₂', co: 'CO', nh3: 'NH₃' };
  return { at: value.dateTime, aqi: index.aqi, pollutant: index.dominantPollutant ? pollutants[index.dominantPollutant] : undefined };
}

export function googleAir(area: Area, key: string, now = Date.now(), request = fetch): Promise<LiveAir> {
  const { latitude, longitude } = areas[area];
  return googleAirAt({ latitude, longitude }, key, now, request);
}

export async function googleAirAt(location: Coordinates, key: string, now = Date.now(), request = fetch): Promise<LiveAir> {
  const base = { location, universalAqi: false, extraComputations: ['LOCAL_AQI'] };
  const nextHour = (Math.floor(now / 3_600_000) + 1) * 3_600_000;
  async function lookup(endpoint: string, body: object) {
    const response = await request(`https://airquality.googleapis.com/v1/${endpoint}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key },
      body: JSON.stringify(body), signal: AbortSignal.timeout(4500), redirect: 'error',
    });
    if (!response.ok) throw new Error('Air data unavailable');
    return response.json();
  }
  const [currentResult, forecastResult] = await Promise.allSettled([
    lookup('currentConditions:lookup', base),
    lookup('forecast:lookup', { ...base, period: { startTime: new Date(nextHour), endTime: new Date(nextHour + 5 * 3_600_000) } }),
  ]);
  const current = currentResult.status === 'fulfilled' ? readIndex(currentResult.value) : undefined;
  if (!current || now - Date.parse(current.at) > 2 * 3_600_000 || Date.parse(current.at) > now + 300_000) throw new Error('No fresh local AQI');
  const hours: unknown[] = forecastResult.status === 'fulfilled' && Array.isArray(forecastResult.value?.hourlyForecasts)
    ? forecastResult.value.hourlyForecasts : [];
  const forecast = hours.map(readIndex).filter((item): item is Reading => Boolean(item && Date.parse(item.at) >= nextHour))
    .sort((left, right) => Date.parse(left.at) - Date.parse(right.at)).slice(0, 6);
  return { current, forecast, source: 'google' };
}

export type Explanation = { source: 'rules' | 'gemini'; text: string };

export async function explain(action: Action, topic: Topic, key: string | undefined, model: string, request = fetch): Promise<Explanation> {
  const fallback: Explanation = { source: 'rules', text: `${action.body} ${action.impact} ${action.alternative}` };
  if (!key || !/^[a-z0-9.-]+$/i.test(model)) return fallback;
  try {
    const response = await request(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key },
      signal: AbortSignal.timeout(15_000), redirect: 'error',
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: 'Explain the supplied recommendation in two or three short sentences. Only paraphrase the supplied advice and its effects. Preserve any fixed schedules and state when a forecast falls outside the selected period. Never describe a lower forecast as safe to exercise in. Do not invent air data, time windows, medical advice, or quantified impacts.' }] },
        contents: [{ parts: [{ text: JSON.stringify({ question: topics[topic], action }) }] }],
        generationConfig: { maxOutputTokens: 300, thinkingConfig: { thinkingBudget: 0 }, responseMimeType: 'application/json', responseSchema: { type: 'OBJECT', properties: { text: { type: 'STRING' } }, required: ['text'] } },
      }),
    });
    if (!response.ok) return fallback;
    const data = await response.json();
    const parsed = JSON.parse(data.candidates?.[0]?.content?.parts?.find((part: { thought?: boolean; text?: string }) => !part.thought && part.text)?.text ?? '');
    if (typeof parsed.text !== 'string' || !parsed.text.trim() || parsed.text.length > 650) return fallback;
    return { source: 'gemini', text: parsed.text.trim() };
  } catch {
    return fallback;
  }
}
