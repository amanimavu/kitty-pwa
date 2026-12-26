import { defineConfig, devices } from '@playwright/test';
import { existsSync } from 'node:fs';

const baseURL = 'http://localhost:4200';
const localChrome = ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable'].some((path) => existsSync(path));
const useSystemChrome = process.env['PLAYWRIGHT_SYSTEM_CHROME'] !== '0' && localChrome;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL,
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'Mobile Chrome',
      use: {
        ...devices['Pixel 7'],
        ...(useSystemChrome ? { channel: 'chrome' } : {}),
      },
    },
  ],
  webServer: {
    command: 'npm start -- --port 4200',
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
