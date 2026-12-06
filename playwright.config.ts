import { defineConfig } from '@playwright/test'

const baseURL = 'http://localhost:3100'
const regressionURL = 'https://127.0.0.1:3101'
const regression = {
  testMatch: '**/regression.spec.ts',
  use: { baseURL: regressionURL, ignoreHTTPSErrors: true, viewport: { width: 1024, height: 768 }, hasTouch: true },
}
const chromium = { launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined } }

export default defineConfig({
  testDir: './tests',
  // The regression projects share a fixture database.
  workers: 1,
  projects: [
    { name: 'public', testMatch: ['**/public.spec.ts', '**/logic.spec.ts'], use: { baseURL, ...chromium } },
    { ...regression, name: 'regression-chromium', use: { ...regression.use, ...chromium } },
    ...(process.env.PLAYWRIGHT_WEBKIT === '1' ? [{
      ...regression, name: 'regression-webkit', use: { ...regression.use, browserName: 'webkit' as const },
    }] : []),
  ],
  webServer: [
    {
      command: 'npm run start -- --port 3100',
      url: baseURL,
      env: { NEXT_PUBLIC_SUPABASE_URL: '', NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: '', APP_ORIGIN: '' },
    },
    { command: 'node tests/fixtures/serve.mjs', url: `${regressionURL}/login`, ignoreHTTPSErrors: true },
  ],
})
