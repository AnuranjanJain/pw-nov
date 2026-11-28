import assert from 'node:assert/strict';
import test from 'node:test';
import { cityQuery, geocodeCity, GeocodingError } from '../server/geocode.ts';

test('city input accepts Unicode names and an optional state without accepting addresses or extra fields', () => {
  assert.equal(cityQuery({ query: '  नई दिल्ली ' }), 'नई दिल्ली');
  assert.equal(cityQuery({ query: ' Pune,   Maharashtra ' }), 'Pune, Maharashtra');
  for (const invalid of [null, [], {}, { query: false }, { query: 'A' }, { query: 'A'.repeat(81) },
    { query: 'Pune, Maharashtra, India' }, { query: 'Pune,' }, { query: '7 Sample Street' },
    { query: 'Pune', text: 'Other input' }, { query: 'https://example.com/' }]) {
    assert.equal(cityQuery(invalid), undefined);
  }
});

test('Google Geocoding distinguishes no matches, configuration rejection, and outages', async () => {
  const probe = (response: Response) => geocodeCity('Pune', 'test-key', async () => response);
  assert.equal(await probe(Response.json({ status: 'ZERO_RESULTS' })), undefined);
  for (const response of [new Response(null, { status: 403 }), new Response(null, { status: 401 }), Response.json({ status: 'REQUEST_DENIED' })]) {
    await assert.rejects(probe(response), (error) => error instanceof GeocodingError && error.code === 'configuration');
  }
  for (const response of [new Response(null, { status: 503 }), Response.json(null), Response.json({ status: 'OK' }), Response.json({ status: 'OVER_QUERY_LIMIT' })]) {
    await assert.rejects(probe(response), (error) => error instanceof GeocodingError && error.code === 'upstream');
  }
});

test('Google Geocoding refuses partial, non-city and malformed coordinates, but accepts an Indian postal town', async () => {
  const components = [
    { long_name: 'Pune', types: ['postal_town'] },
    { short_name: 'IN', types: ['country'] },
  ];
  const town = { types: ['postal_town'], address_components: components, geometry: { location: { lat: 18.52, lng: 73.86 } } };
  const result = await geocodeCity('Pune', 'key', async () => Response.json({ status: 'OK', results: [
    null, { ...town, partial_match: true }, { ...town, types: ['street_address'] },
    { ...town, address_components: [] }, { ...town, geometry: { location: { lat: 100, lng: 'invalid' } } },
    town,
  ] }));
  assert.deepEqual(result, { locationName: 'Pune', coordinates: { latitude: 18.52, longitude: 73.86 } });
});
