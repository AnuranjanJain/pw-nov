import assert from 'node:assert/strict';
import { statSync } from 'node:fs';
import test from 'node:test';

test('the mobile opening film and poster stay within a 250 KB transfer budget', () => {
  const film = statSync(new URL('../public/delhi-dawn.mp4', import.meta.url)).size;
  const poster = statSync(new URL('../public/delhi-dawn-mobile.webp', import.meta.url)).size;
  assert.ok(film + poster <= 250_000, `Mobile opening assets total ${film + poster} bytes`);
});
