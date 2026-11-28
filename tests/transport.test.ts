import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { securityHeaders } from '../server/security.ts';
import { transitDirections } from '../src/transport.ts';

test('transit directions go to Google Maps with the selected area and no household data', () => {
  const url = new URL(transitDirections('Gurugram'));
  assert.equal(url.origin, 'https://www.google.com');
  assert.equal(url.pathname, '/maps/dir/');
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    api: '1', origin: 'Gurugram, India', travelmode: 'transit',
  });
});

test('Vercel applies the same security headers to pages and functions', () => {
  const config = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
  const rule = config.headers.find((entry: { source: string }) => entry.source === '/(.*)');
  assert.ok(rule);
  const headers = Object.fromEntries(rule.headers.map(({ key, value }: { key: string; value: string }) => [key, value]));
  assert.deepEqual(headers, securityHeaders);
});
