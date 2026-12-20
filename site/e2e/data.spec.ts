import { existsSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { parquetWriteBuffer } from 'hyparquet-writer'

// Data requests (made from the Web Worker) are served by Playwright, so these tests do not
// depend on the pipeline build being present.
const samples = parquetWriteBuffer({
  columnData: [
    { name: 'run_accession', data: ['SRRSYN1', 'SRRSYN2', 'SRRSYN3', 'SRRSYN4'], type: 'STRING' },
    {
      name: 'study_accession',
      data: ['PRJSYN1', 'PRJSYN1', 'PRJSYN2', 'PRJSYN3'],
      type: 'STRING',
    },
    { name: 'country_iso3', data: ['SWE', 'unknown', 'USA', 'SWE'], type: 'STRING' },
    { name: 'sex', data: ['female', 'male', 'unknown', 'female'], type: 'STRING' },
  ],
})

const manifest = {
  schema_version: 1,
  data_version: 'e2e',
  source: 'synthetic',
  created_at: '2026-12-18T12:00:00Z',
  row_count: 4,
  files: { samples: 'samples.parquet' },
}

async function serveData(page: Page, options: { failFirst?: boolean } = {}) {
  let failures = options.failFirst ? 1 : 0
  await page.context().route('**/data/manifest.json', async (route) => {
    if (failures > 0) {
      failures--
      await route.abort('failed')
      return
    }
    await route.fulfill({ json: manifest })
  })
  await page
    .context()
    .route('**/data/samples.parquet', (route) =>
      route.fulfill({ body: Buffer.from(samples), contentType: 'application/octet-stream' }),
    )
}

test.describe('data loading', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('counters show the loaded selection', async ({ page }) => {
    await serveData(page)
    await page.goto('./?view=explore')
    await expect(page.getByTestId('counter-samples')).toContainText('4')
    await expect(page.getByTestId('counter-studies')).toContainText('3')
    await expect(page.getByTestId('counter-countries')).toContainText('2')
    await expect(page.getByTestId('filter-live-count')).toHaveText('4 of 4 samples')
    await expect(page.getByTestId('export-count')).toHaveText('4 samples selected')
    await expect(page.getByTestId('data-loading')).toBeHidden()
  })

  test('a network error shows an alert and Retry recovers', async ({ page }) => {
    await serveData(page, { failFirst: true })
    await page.goto('./?view=explore')
    const alert = page.getByRole('alert')
    await expect(alert).toContainText('The data could not be loaded')
    await expect(alert).toContainText('CORS')
    await alert.getByRole('button', { name: 'Retry' }).click()
    await expect(page.getByTestId('filter-live-count')).toHaveText('4 of 4 samples')
    await expect(page.getByRole('alert')).toBeHidden()
  })
})

// The bundled synthetic data come from `python -m pipeline build --out site/public/data`
// (issue #12). CI builds them before e2e (#14); locally run the build first or the test skips.
const bundled = existsSync(new URL('../public/data/manifest.json', import.meta.url))

// In CI a missing build is a failure, not a skip: this test guards that the app loads the data.
test('bundled synthetic data: counters show 5,000 samples, 40 studies, 26 countries', async ({
  page,
}) => {
  test.skip(
    !bundled && !process.env.CI,
    'site/public/data not built: run `uv run python -m pipeline build` first',
  )
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('./?view=explore')
  await expect(page.getByTestId('counter-samples')).toContainText('5,000', { timeout: 15_000 })
  await expect(page.getByTestId('counter-studies')).toContainText('40')
  await expect(page.getByTestId('counter-countries')).toContainText('26')
  await expect(page.getByTestId('filter-live-count')).toHaveText('5,000 of 5,000 samples')
  await expect(page.getByTestId('data-loading')).toBeHidden()
  await expect(page.getByRole('alert')).toBeHidden()
})
