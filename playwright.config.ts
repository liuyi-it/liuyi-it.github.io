import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests/browser',
  workers: 1,
  timeout: 30000,
  expect: { timeout: 8000 },
  use: { actionTimeout: 8000, baseURL: 'http://127.0.0.1:4291', trace: 'retain-on-failure' },
  projects: [
    {
      name: 'chrome',
      use: { browserName: 'chromium', channel: 'chrome', viewport: { width: 1366, height: 830 } },
    },
    {
      name: 'webkit',
      use: {
        browserName: 'webkit',
        serviceWorkers: 'block',
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
  webServer: {
    command: 'npm run preview -- --port 4291 --strictPort --host 127.0.0.1',
    url: 'http://127.0.0.1:4291',
  },
})
