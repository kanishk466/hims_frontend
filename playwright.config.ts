import { defineConfig } from '@playwright/test'

/**
 * Browser smoke tests against a REAL hims-server (not the mock API). They catch what unit tests
 * on mocks cannot: nulls from the database, codes shown instead of labels, broken prints.
 *
 * Before running:
 *   1. hims-server on a fresh, seeded database:
 *        npm run migration:run && npm run seed && npm run start   (in ../hims-server)
 *      The seed's demo users and password (demo@123) are what the tests sign in with.
 *   2. npm run test:smoke   (starts this app on :5173 against http://localhost:3000/api/v1)
 * SMOKE_BASE_URL points the tests at another running copy of the app instead.
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  workers: 1,
  fullyParallel: false,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: process.env.SMOKE_BASE_URL ?? 'http://localhost:5173',
    channel: process.env.SMOKE_CHROME_CHANNEL ?? undefined,
    viewport: { width: 1366, height: 900 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: process.env.SMOKE_BASE_URL
    ? undefined
    : {
        command: 'npx vite --port 5173 --strictPort',
        url: 'http://localhost:5173',
        reuseExistingServer: true,
        env: { VITE_API_BASE_URL: process.env.SMOKE_API_URL ?? 'http://localhost:3000/api/v1' },
      },
})
