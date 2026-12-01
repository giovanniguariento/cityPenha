import { defineConfig, devices } from '@playwright/test';

const skipWebServer = process.env.E2E_SKIP_WEBSERVER === '1';
const headed = process.env.E2E_HEADED === '1';
const slowMo = Number(process.env.E2E_SLOW_MO ?? (headed ? 300 : 0));

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: [['list'], ['html', { open: 'never' }]],
  timeout: 60_000,
  expect: { timeout: 15_000 },
  globalSetup: './e2e/global-setup.ts',
  use: {
    baseURL: process.env.E2E_BASE_URL || 'http://127.0.0.1:4200',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    headless: !headed,
    launchOptions: slowMo > 0 ? { slowMo } : undefined,
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
      testIgnore: /ssr-public\.spec\.ts/,
    },
    {
      name: 'ssr',
      use: {
        ...devices['Desktop Chrome'],
        baseURL: process.env.E2E_SSR_BASE_URL || 'http://127.0.0.1:4000',
      },
      testMatch: /ssr-public\.spec\.ts/,
    },
  ],
  webServer: skipWebServer
    ? undefined
    : {
        command: 'npx ng serve --configuration=e2e --host 127.0.0.1 --port 4200',
        url: 'http://127.0.0.1:4200',
        reuseExistingServer: !process.env.CI,
        timeout: 180_000,
      },
});
