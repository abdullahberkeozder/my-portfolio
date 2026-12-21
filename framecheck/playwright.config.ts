import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  use: { ...devices['Desktop Chrome'], channel: process.env.FRAMECHECK_BROWSER_CHANNEL },
});
