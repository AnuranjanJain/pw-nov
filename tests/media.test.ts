import assert from 'node:assert/strict';
import { statSync } from 'node:fs';
import test from 'node:test';
import { aqiBackgrounds } from '../src/aqi-background.ts';

test('the mobile opening film and poster stay within a 250 KB transfer budget', () => {
  const film = statSync(new URL('../public/delhi-dawn.mp4', import.meta.url)).size;
  const poster = statSync(new URL('../public/delhi-dawn-mobile.webp', import.meta.url)).size;
  assert.ok(film + poster <= 250_000, `Mobile opening assets total ${film + poster} bytes`);
});

test('all CPCB bands have a distinct local desktop and mobile image within the media budget', () => {
  const paths = new Set<string>();
  for (const { desktop, mobile } of Object.values(aqiBackgrounds)) {
    assert.ok(!paths.has(desktop) && !paths.has(mobile));
    paths.add(desktop).add(mobile);
    assert.ok(statSync(new URL(`../public${desktop}`, import.meta.url)).size <= 130_000, desktop);
    assert.ok(statSync(new URL(`../public${mobile}`, import.meta.url)).size <= 35_000, mobile);
  }
  assert.equal(paths.size, 12);
});
