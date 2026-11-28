import { areas, type Area } from './air.ts';

export function transitDirections(area: Area): string {
  const url = new URL('https://www.google.com/maps/dir/');
  url.search = new URLSearchParams({
    api: '1',
    origin: `${areas[area].name}, India`,
    travelmode: 'transit',
  }).toString();
  return url.href;
}
