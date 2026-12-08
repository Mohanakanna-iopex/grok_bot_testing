import { defineConfig, devices } from '@playwright/test';

const port = process.env.PORT || '4173';
const origin = 'http://127.0.0.1:' + port;

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  use: {
    baseURL: origin,
    colorScheme: 'light',
    timezoneId: 'UTC',
    trace: 'on-first-retry',
  },
  webServer: {
    command: 'node e2e/serve.mjs',
    url: origin + '/grok_bot_testing/',
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
    env: { PORT: port },
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
});
