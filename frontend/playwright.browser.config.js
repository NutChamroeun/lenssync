import { defineConfig } from '@playwright/test'
import base from './playwright.config.js'

export default defineConfig({
  ...base,
  testMatch: /browser\.e2e\.js|mobile\.spec\.js/,
  timeout: 85000,
  expect: { timeout: 28000 },
  use: { ...base.use, baseURL: 'http://localhost:5199' },
  webServer: {
    command: 'npm run preview -- --port 5199 --strictPort',
    url: 'http://localhost:5199',
    reuseExistingServer: false,
  },
})
