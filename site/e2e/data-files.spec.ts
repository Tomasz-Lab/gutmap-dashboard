import { expect, test } from '@playwright/test'

// The site build must ship the synthetic dataset built by `python -m pipeline build`.
test('serves the dashboard data files', async ({ request }) => {
  const manifestResponse = await request.get('data/manifest.json')
  expect(manifestResponse.status()).toBe(200)
  const manifest = (await manifestResponse.json()) as {
    schema_version: number
    row_count: number
    files: { samples: string }
  }
  expect(manifest.schema_version).toBe(1)
  expect(manifest.row_count).toBe(5000)

  const samples = await request.get(`data/${manifest.files.samples}`)
  expect(samples.status()).toBe(200)
  const body = await samples.body()
  // Parquet files start and end with the magic bytes "PAR1".
  expect(body.subarray(0, 4).toString()).toBe('PAR1')
  expect(body.subarray(-4).toString()).toBe('PAR1')
})
