export const areas = {
  delhi: { name: 'New Delhi', latitude: 28.6139, longitude: 77.209, values: [342, 326, 298, 264, 237, 278, 314] },
  noida: { name: 'Noida', latitude: 28.5355, longitude: 77.391, values: [438, 421, 408, 389, 366, 390, 419] },
  gurugram: { name: 'Gurugram', latitude: 28.4595, longitude: 77.0266, values: [278, 290, 258, 229, 207, 249, 283] },
} as const;
export type Area = keyof typeof areas;
export type Reading = { at: string; aqi: number; pollutant?: string; pm25?: number };
export type AirSource = 'sample' | 'google' | 'open-meteo';
export type Air = { current: Reading; forecast: Reading[]; source: AirSource; fallback?: boolean; planToken?: string };
export type LiveAir = Air & { source: Exclude<AirSource, 'sample'> };
export type CityAir = { locationName: string; air: LiveAir };
export const choices = {
  household: ['Adults', 'Child or sensitive household'],
  schedule: ['Flexible activity', 'Fixed school pickup'],
  activity: ['Morning', 'Afternoon', 'Evening'],
  commute: ['Solo car', 'Public transport', 'Walk or cycle'],
  purifier: ['No purifier', 'Purifier available'],
} as const;
export type Profile = { [Key in keyof typeof choices]: (typeof choices)[Key][number] };
export const defaults: Profile = { household: 'Adults', schedule: 'Flexible activity', activity: 'Afternoon', commute: 'Solo car', purifier: 'Purifier available' };
export const topics = { outdoor: 'When should we go out?', indoor: 'What can I do indoors?', travel: 'How can I commute greener?' } as const;
export type Topic = keyof typeof topics;

export function sampleAir(area: Area): Air {
  const [aqi, ...forecast] = areas[area].values;
  return {
    current: { at: '2025-01-15T02:30:00Z', aqi, pollutant: 'PM₂.₅' },
    forecast: forecast.map((value, index) => ({ at: new Date(Date.UTC(2025, 0, 15, 4 + 2 * index, 30)).toISOString(), aqi: value })),
    source: 'sample',
  };
}

const indiaLabels = ['Good', 'Satisfactory', 'Moderate', 'Poor', 'Very poor', 'Severe'] as const;
const usLabels = ['Good', 'Moderate', 'Unhealthy for sensitive groups', 'Unhealthy', 'Very unhealthy', 'Hazardous'] as const;
const indiaLimits = [50, 100, 200, 300, 400];
const usLimits = [50, 100, 150, 200, 300];

export function riskBand(aqi: number, source: AirSource = 'sample') {
  const limits = source === 'open-meteo' ? usLimits : indiaLimits;
  const band = limits.findIndex((limit) => aqi <= limit);
  return band < 0 ? 5 : band;
}

export function category(aqi: number) {
  return indiaLabels[riskBand(aqi)];
}

export function categoryForSource(aqi: number, source: AirSource) {
  const labels = source === 'open-meteo' ? usLabels : indiaLabels;
  return labels[riskBand(aqi, source)];
}

export function illustrationBand(aqi: number, source: AirSource) {
  return indiaLabels[riskBand(aqi, source)];
}

export function indexName(source: AirSource) {
  return source === 'open-meteo' ? 'US AQI' : 'India CPCB AQI';
}

const istTime = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', hour12: true });
const istDate = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium' });
const istHour = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: 'numeric', hourCycle: 'h23' });

export function time(at: string) {
  return istTime.format(new Date(at)).toUpperCase();
}

export function bestWindow(air: Air) {
  const best = air.forecast.reduce<Reading | undefined>((lowest, point) =>
    !lowest || point.aqi < lowest.aqi ? point : lowest, undefined);
  return best && best.aqi < air.current.aqi ? best : undefined;
}

export type Action = { id: Topic; title: string; body: string; impact: string; alternative: string };

export function makePlan(profile: Profile, air: Air): Action[] {
  const sensitive = profile.household !== 'Adults';
  const fixed = profile.schedule === 'Fixed school pickup';
  const readingBand = riskBand(air.current.aqi, air.source);
  const severe = readingBand === 5;
  const polluted = readingBand >= 3 || (sensitive && readingBand >= 2);
  const periodStart = { Morning: 6, Afternoon: 12, Evening: 17 }[profile.activity];
  const periodEnd = { Morning: 12, Afternoon: 17, Evening: 22 }[profile.activity];
  const inPeriod = air.forecast.filter((reading) => {
    const hour = Number(istHour.format(new Date(reading.at)));
    return hour >= periodStart && hour < periodEnd;
  });
  const best = bestWindow({ ...air, forecast: inPeriod });
  const outsidePeriod = inPeriod.length === 0 ? bestWindow(air) : undefined;
  const outdoorAlternative = best
    ? `If you must go out, ${time(best.at)} has a lower forecast reading. Recheck before leaving.`
    : outsidePeriod
      ? `No forecast is available for your selected ${profile.activity.toLowerCase()} period. The forecast at ${time(outsidePeriod.at)} is lower and outside that period. Recheck before leaving.`
      : 'For essential trips, limit strenuous activity and keep time outside brief when pollution is elevated.';
  const outdoor = {
    id: 'outdoor',
    title: fixed ? 'Keep school pickup short'
      : severe ? 'Move nonessential outdoor activity indoors'
      : polluted ? 'Move strenuous activity indoors'
      : 'Check conditions before heading out',
    body: fixed
      ? 'Keep the pickup time. Ask whether your child can wait indoors and choose a pickup point away from idling traffic if possible.'
      : severe
        ? 'Choose indoor alternatives for nonessential outdoor plans. Keep outdoor time brief for any trip you cannot change.'
        : polluted
          ? sensitive ? 'Choose indoor play or exercise for the sensitive household member today.' : 'Swap vigorous outdoor exercise for an indoor session when readings are elevated.'
        : 'Use the hourly forecast to plan your activity and check conditions again before leaving.',
    impact: 'Less time outdoors during elevated pollution can reduce exposure.',
    alternative: fixed || severe ? 'For essential trips, limit strenuous activity and keep time outside brief when pollution is elevated.' : outdoorAlternative,
  } satisfies Action;
  const indoor = {
    id: 'indoor',
    title: profile.purifier === 'Purifier available' ? 'Clean the air in one room' : 'Cut indoor smoke at the source',
    body: profile.purifier === 'Purifier available'
      ? 'Use an appropriately sized particle filter in the room your household uses most. Follow its filter replacement guidance.'
      : 'Skip incense and candles, and use an exhaust fan that vents outside while cooking if available.',
    impact: 'Reducing indoor particle sources or filtering room air can lower indoor particle exposure.',
    alternative: 'Recheck outdoor conditions before airing out a room. Keep necessary ventilation for cooking and combustion appliances.',
  } satisfies Action;
  const travel = {
    id: 'travel',
    title: profile.commute === 'Solo car' ? 'Swap one solo car trip' : profile.commute === 'Public transport' ? 'Keep the shared commute' : 'Adapt your active commute',
    body: profile.commute === 'Solo car' ? 'Try a bus, the Metro where available, or a shared ride for one practical trip. If driving, switch off the engine when parked and safe to do so.' : profile.commute === 'Public transport' ? 'Use your usual transit route and wait away from idling vehicles if practical.' : polluted ? 'Consider transit for a long or strenuous trip while pollution is elevated.' : 'Choose quieter streets away from heavy traffic where practical.',
    impact: profile.commute === 'Solo car'
      ? 'Taking transit instead of driving can remove one private car trip and its tailpipe emissions.'
      : profile.commute === 'Public transport'
        ? 'Sharing a ride uses fewer vehicles than making the same trips in separate cars.'
        : 'Walking and cycling produce no direct tailpipe emissions. Reducing outdoor exertion can lower pollution exposure on an elevated day.',
    alternative: 'If the trip cannot change, combine errands where practical and avoid unnecessary idling.',
  } satisfies Action;
  return !fixed && polluted && sensitive ? [indoor, outdoor, travel] : [outdoor, indoor, travel];
}

export function communityBrief(locationName: string, air: Air, selected?: Reading): string {
  const { current } = air;
  const day = istDate.format(new Date(current.at));
  const source = { sample: 'Sample scenario', google: 'Google Maps Air Quality', 'open-meteo': 'Model estimate' }[air.source];
  return [
    `Saans · ${locationName} · ${source}`,
    `${day}, ${time(current.at)} IST: ${indexName(air.source)} ${current.aqi} (${categoryForSource(current.aqi, air.source)}).`,
    selected ? `Forecast for ${time(selected.at)} IST: AQI ${selected.aqi} (${categoryForSource(selected.aqi, air.source)}). Recheck before heading out.` : '',
    air.source === 'open-meteo' ? 'Model estimate from Open-Meteo and Copernicus CAMS. Location data from GeoNames.' : '',
    '• Where possible, move strenuous outdoor activities indoors when pollution is elevated.',
    '• Reduce indoor smoke from candles and incense.',
    '• Share a ride or use public transport where practical.',
  ].filter(Boolean).join('\n');
}
