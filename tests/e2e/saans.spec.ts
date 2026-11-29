import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('a severe day adapts to a fixed school pickup and offers a transit route @cross-browser', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('combobox', { name: 'Choose area' }).selectOption('noida');
  await expect(page.getByText('Severe', { exact: true }).first()).toBeVisible();
  await expect(page.locator('.film img')).toHaveAttribute('src', '/aqi-backgrounds/severe.webp');
  await expect(page.getByText('AQI ILLUSTRATION · SEVERE')).toBeVisible();
  await expect(page.locator('.film video')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Move nonessential outdoor activity indoors' })).toBeVisible();

  await page.getByRole('combobox', { name: 'Household' }).selectOption('Child or sensitive household');
  await page.getByRole('combobox', { name: 'Schedule' }).selectOption('Fixed school pickup');
  await page.getByRole('combobox', { name: 'Indoor setup' }).selectOption('No purifier');
  await expect(page.getByRole('heading', { name: 'Keep school pickup short' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Cut indoor smoke at the source' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Plan a transit trip in Google Maps/ }))
    .toHaveAttribute('href', /maps\/dir\/\?api=1&origin=Noida%2C\+India&travelmode=transit$/);

  await page.getByRole('button', { name: /4 PM.*366/ }).click();
  await expect(page.getByText(/72 AQI points lower/)).toBeVisible();
  await page.getByText('View checklist').click();
  const brief = page.locator('.community pre');
  await expect(brief).toContainText('Forecast for 4:00 PM IST: AQI 366');
  await expect(brief).not.toContainText(/purifier|sensitive|school pickup/);

  await page.getByRole('button', { name: 'When should we go out?' }).click();
  await expect(page.getByText('Rule-based explanation', { exact: true })).toBeVisible();
  await expect(page.locator('.reply')).toContainText('Keep the pickup time');
});

test('a live city plan explains fixed pickup and keeps the fallback readable @cross-browser', async ({ page }) => {
  // 640 CSS pixels approximates the viewport available at 200% desktop zoom.
  await page.setViewportSize({ width: 640, height: 480 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/api/config', (route) => route.fulfill({
    json: { liveAir: true, liveProvider: 'open-meteo', gemini: true, voice: false },
  }));
  await page.route('**/api/city', (route) => route.fulfill({ json: {
    locationName: 'Noida, Uttar Pradesh',
    air: {
      source: 'open-meteo',
      current: { aqi: 310, at: '2026-11-28T08:00:00Z' },
      forecast: [],
      planToken: 'verified-test-snapshot',
    },
  } }));
  let expired = false;
  await page.route('**/api/explain', (route) => {
    expect(route.request().postDataJSON()).toMatchObject({
      planToken: 'verified-test-snapshot',
      topic: 'outdoor',
      profile: { schedule: 'Fixed school pickup' },
    });
    expect(route.request().postDataJSON()).not.toHaveProperty('area');
    return expired
      ? route.fulfill({ status: 409 })
      : route.fulfill({ json: { source: 'gemini', text: 'Keep the pickup time and ask whether your child can wait indoors.' } });
  });
  await page.goto('/');
  const search = page.getByRole('textbox', { name: 'Search an Indian city' });
  await search.fill('Noida');
  await search.press('Enter');
  await expect(page.locator('.aqi-location')).toHaveText('Noida, Uttar Pradesh');
  await expect(page.locator('.aqi .severity')).toHaveText('Hazardous');
  await page.getByRole('combobox', { name: 'Household' }).selectOption('Child or sensitive household');
  await page.getByRole('combobox', { name: 'Schedule' }).selectOption('Fixed school pickup');
  await page.getByRole('combobox', { name: 'Indoor setup' }).selectOption('No purifier');
  await expect(page.getByRole('heading', { name: 'Keep school pickup short' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Cut indoor smoke at the source' })).toBeVisible();
  const ask = page.getByRole('button', { name: 'When should we go out?' });
  await ask.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByText('Explained by Gemini', { exact: true })).toBeVisible();
  expired = true;
  await ask.press('Enter');
  await expect(page.getByText('Refresh the live reading to get a new Gemini explanation.')).toBeVisible();
  await expect(page.locator('.reply')).toContainText('Keep the pickup time');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(640);
  const audit = await new AxeBuilder({ page }).include('#assistant').withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(audit.violations.map(({ id }) => id)).toEqual([]);
});

test('a failed live AQI request shows the correct branded sample fallback', async ({ page }) => {
  await page.route('**/api/config', (route) => route.fulfill({ json: { liveAir: true, gemini: false, voice: false } }));
  await page.route('**/api/air?*', (route) => route.fulfill({ status: 503 }));
  await page.goto('/');
  await page.getByRole('combobox', { name: 'Choose area' }).selectOption('gurugram');
  await page.getByRole('checkbox', { name: 'Use live Google air data' }).check();
  await expect(page.getByRole('status').filter({ hasText: 'Live air data unavailable' })).toBeVisible();
  await expect(page.locator('.aqi-number')).toHaveText('278');
  await expect(page.getByText('Sample forecast')).toBeVisible();
});

test('mobile keyboard flow, reduced motion and accessibility rules work with the production CSP', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const response = await page.goto('/');
  expect(response?.headers()['content-security-policy']).toContain("style-src 'self';");
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();
  await expect(page.getByRole('button', { name: '2D view' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('video')).toHaveCount(0);
  await expect(page.locator('.film img')).toHaveJSProperty('complete', true);
  expect(await page.locator('.film img').evaluate((element: HTMLImageElement) => element.currentSrc)).toContain('delhi-dawn-mobile.webp');
  const screenFits = await page.evaluate(() => document.documentElement.scrollWidth === document.documentElement.clientWidth);
  expect(screenFits).toBe(true);
  const audit = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(audit.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(({ target }) => target) }))).toEqual([]);
  const resources = await page.evaluate(() => {
    const entries = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
    return {
      code: entries
        .filter(({ name }) => /\/assets\/[^/]+\.(?:js|css)$/.test(new URL(name).pathname))
        .reduce((bytes, entry) => bytes + entry.decodedBodySize, 0),
      requests: entries.map(({ name }) => new URL(name).pathname),
    };
  });
  expect(resources.code).toBeGreaterThan(0);
  expect(resources.code).toBeLessThanOrEqual(285_000);
  expect(resources.requests).not.toContain('/delhi-dawn.mp4');
  expect(resources.requests).not.toContain('/demo/saans-walkthrough.mp4');
});

test('the opening film pauses offscreen and does not resume a manually paused clip', async ({ page }) => {
  await page.goto('/');
  const film = page.locator('.film video');
  const pause = page.getByRole('button', { name: 'Pause opening film' });
  await expect(pause).toBeVisible();
  await page.locator('#assistant').scrollIntoViewIfNeeded();
  await expect(film).toHaveJSProperty('paused', true);
  await page.locator('.hero').scrollIntoViewIfNeeded();
  await pause.click();
  await expect(film).toHaveJSProperty('paused', true);
  await page.locator('#assistant').scrollIntoViewIfNeeded();
  await page.locator('.hero').scrollIntoViewIfNeeded();
  await expect(page.getByRole('button', { name: 'Play opening film' })).toBeVisible();
  await expect(film).toHaveJSProperty('paused', true);
});

test('a generated explanation and its narrated recommendation remain accessible under CSP', async ({ page }) => {
  await page.route('**/api/config', (route) => route.fulfill({ json: { liveAir: false, gemini: true, voice: true } }));
  await page.route('**/api/explain', (route) => route.fulfill({
    json: { source: 'gemini', text: 'Move strenuous outdoor activity indoors when pollution is elevated.' },
  }));
  let voiceRequests = 0;
  await page.route('**/api/voice', (route) => {
    voiceRequests++;
    expect(route.request().postDataJSON()).toMatchObject({ area: 'delhi', topic: 'outdoor' });
    return route.fulfill({ path: 'tests/fixtures/voice-tone.mp3', contentType: 'audio/mpeg' });
  });

  await page.goto('/');
  await page.getByRole('button', { name: 'When should we go out?' }).click();
  await expect(page.getByText('Explained by Gemini', { exact: true })).toBeVisible();
  expect(voiceRequests).toBe(0);
  await page.getByRole('button', { name: 'Listen to the recommendation with Vasudha' }).click();
  const audio = page.locator('audio[aria-label="Vasudha recommendation audio"]');
  await expect(audio).toBeVisible();
  await expect.poll(() => audio.evaluate((player: HTMLAudioElement) => player.readyState)).toBeGreaterThanOrEqual(2);
  expect(voiceRequests).toBe(1);

  await page.getByRole('combobox', { name: 'Schedule' }).selectOption('Fixed school pickup');
  await expect(audio).toHaveCount(0);
  await expect(page.getByText('Explained by Gemini', { exact: true })).toHaveCount(0);
});

test('city search updates AQI, forecast and transit while failed searches preserve the last view', async ({ page }) => {
  await page.route('**/api/config', (route) => route.fulfill({ json: { liveAir: true, gemini: false, voice: false } }));
  await page.route('**/api/city', (route) => {
    const { query } = route.request().postDataJSON();
    if (query !== 'Mumbai') return route.fulfill({ status: 404, json: { error: 'No matching Indian city.' } });
    return route.fulfill({ json: {
      locationName: 'Mumbai, Maharashtra',
      air: {
        source: 'google',
        current: { aqi: 163, at: '2026-11-28T08:00:00Z' },
        forecast: [{ aqi: 132, at: '2026-11-28T09:00:00Z' }],
      },
    } });
  });
  await page.goto('/');
  const input = page.getByRole('textbox', { name: 'Search an Indian city' });
  const search = page.getByRole('button', { name: 'Get AQI' });
  await input.fill('Mumbai');
  await search.click();
  await expect(page.locator('.aqi-location')).toHaveText('Mumbai, Maharashtra');
  await expect(page.locator('.aqi-number')).toHaveText('163');
  await expect(page.locator('.film img')).toHaveAttribute('src', '/aqi-backgrounds/moderate.webp');
  await expect(page.getByText('Hourly forecast', { exact: true })).toBeVisible();
  const travel = page.getByRole('link', { name: /Plan a transit trip in Google Maps/ });
  await expect(travel).toHaveAttribute('href', /Mumbai%2C\+Maharashtra%2C\+India/);

  await input.fill('Unknown City');
  await search.click();
  await expect(page.getByRole('status').filter({ hasText: 'No matching Indian city.' })).toBeVisible();
  await expect(page.locator('.aqi-number')).toHaveText('163');
  await page.getByRole('button', { name: 'Return to sample' }).click();
  await expect(page.locator('.aqi-location')).toHaveText('New Delhi');
  await expect(page.locator('.aqi-number')).toHaveText('342');
  const audit = await new AxeBuilder({ page }).include('.city-search').withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(audit.violations).toEqual([]);
});

test('modeled city AQI shows its US scale, source, and matching artwork on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/api/config', (route) => route.fulfill({ json: { liveAir: true, liveProvider: 'open-meteo', gemini: false, voice: false } }));
  await page.route('**/api/city', (route) => route.fulfill({ json: {
    locationName: 'Mumbai, Maharashtra',
    air: {
      source: 'open-meteo',
      current: { aqi: 151, at: '2026-11-28T08:00:00Z', pm25: 64.5 },
      forecast: [{ aqi: 145, at: '2026-11-28T09:00:00Z' }],
    },
  } }));
  await page.goto('/');
  await page.getByRole('textbox', { name: 'Search an Indian city' }).fill('Mumbai');
  await page.getByRole('button', { name: 'Get AQI' }).click();
  await expect(page.locator('.aqi-number')).toHaveText('151');
  await expect(page.locator('.aqi-footer')).toContainText('US AQI');
  await expect(page.locator('.aqi .severity')).toHaveText('Unhealthy');
  await expect(page.locator('.aqi')).toContainText('PM₂.₅: 64.5 µg/m³');
  await expect(page.locator('.film img')).toHaveAttribute('src', '/aqi-backgrounds/poor.webp');
  await expect(page.getByRole('link', { name: 'Copernicus CAMS' })).toBeVisible();
  await expect(page.locator('.community pre')).toContainText('Open-Meteo and Copernicus CAMS');
  const audit = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(audit.violations.map(({ id }) => id)).toEqual([]);
});
