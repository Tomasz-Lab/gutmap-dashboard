import { expect, test } from '@playwright/test'

// Runs only with playwright.s3.config.ts (local S3 emulator + VITE_DATA_URL build).
const dataUrl = 'http://localhost:4566/gutmap-dev/dashboard/'

test('loads the published synthetic data from the local S3 emulator', async ({ page }) => {
  const requested: string[] = []
  // Data requests come from the Web Worker; context-level events include them.
  page.context().on('request', (req) => requested.push(req.url()))

  await page.goto('./?view=explore')
  await expect(page.getByTestId('counter-samples')).toContainText('5,000', { timeout: 30_000 })
  await expect(page.getByTestId('filter-live-count')).toHaveText('5,000 of 5,000 samples')
  await expect(page.getByRole('alert')).toBeHidden()

  // The 5,000 rows came from S3 (current.json → <data_version>/samples.parquet), not from the
  // bundled data, which has the same row count.
  expect(requested).toContain(`${dataUrl}current.json`)
  expect(requested.some((u) => u.startsWith(dataUrl) && u.endsWith('samples.parquet'))).toBe(true)
  expect(requested.filter((u) => u.includes('/gutmap-dashboard/data/'))).toEqual([])
})
