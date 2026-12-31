import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4174'

export default defineConfig({
  testDir: './e2e',
  use: {
    baseURL,
    channel: process.env.PW_CHANNEL,
    viewport: { width: 1440, height: 960 },
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run preview -- --port 4174 --strictPort',
    url: baseURL,
    reuseExistingServer: true,
  },
})
