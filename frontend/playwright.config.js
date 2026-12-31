import { defineConfig } from '@playwright/test'
export default defineConfig({
  testMatch: /.*\.spec\.js/,
  timeout: 60000,
  expect: { timeout: 12000 },
  workers: 1,
  use: {
    baseURL: process.env.LENSSYNC_TEST_URL || 'http://localhost:5173',
    launchOptions: {
      executablePath: process.env.LENSSYNC_CHROMIUM || undefined,
      args: [
        '--allow-loopback-in-peer-connection',
        '--use-fake-device-for-media-stream',
        '--use-fake-ui-for-media-stream',
      ],
    },
  },
})
