import { defineConfig, devices } from '@playwright/test'

/** run by `src/fixtures/network-monitor.fixture.spec.ts` */
export default defineConfig({
  testDir: import.meta.dirname,
  // not `.spec.ts`: vitest would pick them up
  testMatch: '*.pw.ts',
  outputDir: process.env['E2E_OUTPUT_DIR'],
  fullyParallel: true,
  timeout: 15_000,
  use: { baseURL: process.env['E2E_BASE_URL'] },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
})
