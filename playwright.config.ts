import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests of the critical member journeys, against a local API (dev sign-in, its own
 * throwaway data directory) and the Vite dev server, on ports that do not clash with `npm run dev`.
 *
 *   npm run e2e                      # Chromium (CI installs it with `npx playwright install chromium`)
 *   PW_CHANNEL=msedge npm run e2e    # use an installed Edge or Chrome instead of downloading a browser
 *
 * These tests never touch staging or production: they cannot, because dev sign-in only exists
 * when the API runs with STAGE=local/test.
 */
const API_PORT = 8790;
const WEB_PORT = 5190;
const channel = process.env.PW_CHANNEL;

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    trace: 'retain-on-failure',
    ...(channel ? { channel } : {}),
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], ...(channel ? { channel } : {}) } },
    { name: 'phone', use: { ...devices['Pixel 7'], ...(channel ? { channel } : {}) } },
  ],
  webServer: [
    {
      command: 'node tests/e2e/start-api.mjs',
      url: `http://localhost:${API_PORT}/v1/health`,
      env: { PORT: String(API_PORT) },
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      // Its own port and data: safe alongside `npm run dev`, whose Vite lock it bypasses.
      command: 'npm run dev -w @fewblocksaway/web -- --bypass-lock',
      url: `http://localhost:${WEB_PORT}`,
      env: { WEB_PORT: String(WEB_PORT), API_PROXY_TARGET: `http://localhost:${API_PORT}` },
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});
