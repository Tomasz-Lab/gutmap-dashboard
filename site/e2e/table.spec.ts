import { expect, test } from '@playwright/test'

// Runs on the synthetic dataset from `python -m pipeline build` (5,000 rows, no filters).
test.use({ viewport: { width: 1440, height: 900 } })

test('the sample table lists the selection and sorts by a column', async ({ page }) => {
  await page.goto('./?view=explore')
  const table = page.getByRole('table', { name: 'Selected samples' })
  await expect(table).toHaveAttribute('aria-rowcount', '5001')
  await expect(page.getByTestId('table-count')).toContainText('of 5,000 selected samples')

  const rows = table.getByTestId('table-row')
  const firstRun = rows.first().getByRole('cell').first()
  await expect(firstRun).toHaveText('SRRSYN0000001')
  // Virtualised: only the rows in view (plus overscan) are in the DOM.
  expect(await rows.count()).toBeLessThan(60)

  const run = page.getByRole('columnheader', { name: /Run accession/ })
  await run.getByRole('button').click()
  await expect(run).toHaveAttribute('aria-sort', 'ascending')
  await run.getByRole('button').click()
  await expect(run).toHaveAttribute('aria-sort', 'descending')
  await expect(firstRun).toHaveText('SRRSYN0005000')

  // Scrolling to the end fetches the last rows.
  await page.getByTestId('sample-table').evaluate((el) => (el.scrollTop = el.scrollHeight))
  await expect(table.locator('[aria-rowindex="5001"]')).toContainText('SRRSYN0000001')
})

test('study and publication cells link to ENA and PubMed', async ({ page }) => {
  await page.goto('./?view=explore')
  const row = page.getByTestId('table-row').first()
  await expect(row.getByRole('link').first()).toHaveAttribute(
    'href',
    /^https:\/\/www\.ebi\.ac\.uk\/ena\/browser\/view\/PRJSYN/,
  )
  await expect(row.getByRole('link', { name: /^\d+$/ })).toHaveAttribute(
    'href',
    /^https:\/\/pubmed\.ncbi\.nlm\.nih\.gov\/\d+\/$/,
  )
})

test('the column picker adds a column and remembers it after reload', async ({ page }) => {
  await page.goto('./?view=explore')
  await page.getByRole('button', { name: /^Columns/ }).click()
  await page
    .getByRole('group', { name: 'Table columns' })
    .getByRole('checkbox', { name: 'Sample accession' })
    .check()
  await expect(page.getByRole('columnheader', { name: /Sample accession/ })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('columnheader', { name: /Sample accession/ })).toBeAttached()
})
