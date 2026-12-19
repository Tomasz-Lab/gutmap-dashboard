import { defineConfig, devices } from '@playwright/test'

// End-to-end test against the local S3 emulator (issues #57/#58, ADR 0008):
//   pnpm -C site exec playwright test -c playwright.s3.config.ts
// Starts `python -m pipeline s3-local --publish` (moto on :4566 with the synthetic data built
// and published to dashboard/) and a production build with VITE_DATA_URL pointing at it.
// Kept out of the default `pnpm e2e` (see testIgnore in playwright.config.ts).

const s3Port = 4566
const previewPort = 4174
const dataUrl = `http://localhost:${s3Port}/gutmap-dev/dashboard/`
// Separate output folder so the default `dist/` (bundled data) is left alone.
const outDir = 'node_modules/.cache/dist-s3'

export default defineConfig({
  testDir: './e2e',
  testMatch: 's3.spec.ts',
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['html', { open: 'never' }], ['github']] : 'list',
  use: {
    baseURL: `http://localhost:${previewPort}/gutmap-dashboard/`,
    trace: 'on-first-retry',
  },
  projects: [{ name: 'chromium-s3', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      // Ready once current.json is published: 404 before, 200 after.
      command: `uv run python -m pipeline s3-local --publish --port ${s3Port} --bucket gutmap-dev`,
      cwd: '..',
      url: `${dataUrl}current.json`,
      reuseExistingServer: false,
      timeout: 120_000,
      stdout: 'ignore',
      stderr: 'pipe',
    },
    {
      // VITE_DATA_URL is read at build time, so this needs its own build.
      command: `pnpm exec vite build --outDir ${outDir} && pnpm exec vite preview --outDir ${outDir} --port ${previewPort} --strictPort`,
      url: `http://localhost:${previewPort}/gutmap-dashboard/`,
      env: { VITE_DATA_URL: dataUrl },
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
})
