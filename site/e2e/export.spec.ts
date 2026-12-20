import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

// Runs on the synthetic dataset from `python -m pipeline build` (5,000 rows, no filters).
test.use({ viewport: { width: 1440, height: 900 } })

const today = () => {
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

async function download(page: Page, button: string) {
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: button }).click(),
  ])
  const text = await readFile((await file.path())!, 'utf8')
  // Every file ends with a line break: drop the empty last element.
  return { name: file.suggestedFilename(), lines: text.split(/\r?\n/).slice(0, -1) }
}

test('exports exactly the selected samples', async ({ page }) => {
  await page.goto('./?view=explore')
  const bar = page.getByRole('region', { name: 'Export' })
  await expect(bar.getByTestId('export-count')).toHaveText('5,000 samples selected')
  await expect(bar.getByRole('button', { name: 'Sample IDs (TXT)' })).toBeEnabled()

  const txt = await download(page, 'Sample IDs (TXT)')
  expect(txt.name).toBe(`gutmap_samples_5000_${today()}.txt`)
  expect(txt.lines).toHaveLength(5000)
  expect(new Set(txt.lines).size).toBe(5000)

  const csv = await download(page, 'Sample IDs (CSV)')
  expect(csv.name).toBe(`gutmap_samples_5000_${today()}.csv`)
  expect(csv.lines).toHaveLength(5001)
  expect(csv.lines[0]).toBe('run_accession')

  const meta = await download(page, 'Metadata (CSV)')
  expect(meta.name).toBe(`gutmap_metadata_5000_${today()}.csv`)
  expect(meta.lines).toHaveLength(5001)
  expect(meta.lines[0]).toMatch(/^run_accession,study_accession,/)
})

test('the download command stays disabled with an explanation', async ({ page }) => {
  await page.goto('./?view=explore')
  const command = page.getByRole('button', { name: 'Download command' })
  await expect(command).toBeDisabled()
  await expect(command).toHaveAccessibleDescription(/available once S3 file locations are added/i)
})
