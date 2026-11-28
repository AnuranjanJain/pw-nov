import { defineConfig } from '@playwright/test';

const port = 4181;
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: './tests/e2e',
  use: {
    baseURL,
    browserName: 'chromium',
    trace: 'retain-on-failure',
    ...(process.env.CHROMIUM_EXECUTABLE
      ? { launchOptions: { executablePath: process.env.CHROMIUM_EXECUTABLE } }
      : {}),
  },
  webServer: {
    command: 'npm start',
    url: baseURL,
    env: { PORT: String(port), GEMINI_API_KEY: '', GNANI_API_KEY: '', ENABLE_GOOGLE_AIR: 'false', ENABLE_OPEN_METEO: 'false' },
  },
});
