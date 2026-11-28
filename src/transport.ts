export function transitDirections(locationName: string): string {
  const url = new URL('https://www.google.com/maps/dir/');
  url.search = new URLSearchParams({
    api: '1',
    origin: `${locationName}, India`,
    travelmode: 'transit',
  }).toString();
  return url.href;
}
