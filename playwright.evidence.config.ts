import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/visual-evidence',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  use: {
    baseURL: process.env.RING_EVIDENCE_BASE_URL ?? 'http://localhost:6006',
    locale: 'en-US',
    timezoneId: 'UTC',
    deviceScaleFactor: 1,
    colorScheme: 'light',
    launchOptions: { args: ['--force-color-profile=srgb', '--disable-lcd-text'] },
  },
  expect: { toHaveScreenshot: { animations: 'disabled', caret: 'hide', scale: 'css' } },
});
