import { defineConfig } from '@playwright/test'

const port = Number(process.env.PW_PORT ?? 4187)
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error('Invalid PW_PORT')
const baseURL = 'http://127.0.0.1:' + port

export default defineConfig({
  testDir: './e2e',
  workers: 2,
  use: {
    baseURL,
    channel: process.env.PW_CHANNEL,
    viewport: { width: 1440, height: 960 },
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run preview -- --port ' + port + ' --strictPort',
    url: baseURL,
    reuseExistingServer: false,
  },
})
