import { defineConfig } from '@playwright/test'

/** run by `src/fixtures/register-cleanup.fixture.spec.ts` */
export default defineConfig({
  testDir: import.meta.dirname,
  // not `.spec.ts`: vitest would pick them up
  testMatch: '*.pw.ts',
  outputDir: process.env['E2E_OUTPUT_DIR'],
  fullyParallel: true,
  timeout: 5000,
})
