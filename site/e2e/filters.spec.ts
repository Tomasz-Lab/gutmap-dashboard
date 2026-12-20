import { expect, test, type Page } from '@playwright/test'

// Runs against the synthetic dataset built by `python -m pipeline build` (5,000 rows).
test.use({ viewport: { width: 1440, height: 1000 } })

const TOTAL = '5,000'

/**
 * The live counter's selected number, once the first results are in. The total ("of 5,000")
 * arrives with the dataset, before the results, so wait for the selected number itself: reading
 * it earlier gives the "–" placeholder.
 */
async function selectedCount(page: Page): Promise<string> {
  const counter = page.getByTestId('filter-live-count')
  await expect(counter).toContainText(`of ${TOTAL} samples`)
  await expect(counter.locator('strong')).toHaveText(/^\d[\d,]*$/)
  return (await counter.locator('strong').textContent()) ?? ''
}

test('ticking a sex value narrows the counter and adds a chip', async ({ page }) => {
  await page.goto('./?view=explore')
  expect(await selectedCount(page)).toBe(TOTAL)

  const sex = page.getByRole('group', { name: 'Sex' })
  await sex.getByRole('checkbox', { name: /^Female/ }).check()

  const counter = page.getByTestId('filter-live-count')
  await expect(counter.locator('strong')).not.toHaveText(TOTAL)
  await expect(page.getByRole('button', { name: 'Remove filter Sex: Female' })).toBeVisible()
  await expect(page).toHaveURL(/[?&]v=1&sex=female(&|$)/)
})

test('moving a range adds a chip; the URL restores the selection; Reset all clears it', async ({
  page,
}) => {
  await page.goto('./?view=explore')
  expect(await selectedCount(page)).toBe(TOTAL)

  const ageMin = page.getByRole('slider', { name: 'Age (years) minimum' })
  await ageMin.focus()
  await page.keyboard.press('PageUp')
  await page.keyboard.press('PageUp')

  const chips = page.getByTestId('active-filters')
  await expect(chips.getByText(/^Age: ≥ \d+/)).toBeVisible()
  const live = page.getByTestId('filter-live-count').locator('strong')
  await expect(live).not.toHaveText(TOTAL)
  const ageOnly = await selectedCount(page)
  await page.getByRole('group', { name: 'Sex' }).getByRole('checkbox', { name: /^Male/ }).check()
  await expect(page).toHaveURL(/[?&]age=\d+-~u/)
  await expect(page).toHaveURL(/[?&]sex=male/)
  // Read the count only once the results for both filters are in, not the age-only one.
  await expect(live).not.toHaveText(ageOnly)
  const filtered = await selectedCount(page)
  const chipTexts = await chips.getByRole('listitem').allTextContents()

  // Reload with the URL: same selection, same count, same chips.
  await page.reload()
  await expect(page.getByTestId('filter-live-count').locator('strong')).toHaveText(filtered)
  await expect(chips.getByRole('listitem')).toHaveText(chipTexts)
  await expect(
    page.getByRole('group', { name: 'Sex' }).getByRole('checkbox', { name: /^Male/ }),
  ).toBeChecked()

  // Removing a chip updates everything.
  await page.getByRole('button', { name: 'Remove filter Sex: Male' }).click()
  await expect(page.getByRole('button', { name: 'Remove filter Sex: Male' })).toHaveCount(0)
  await expect(page).not.toHaveURL(/sex=/)

  await page.getByRole('button', { name: 'Reset all' }).click()
  await expect(page.getByTestId('filter-live-count').locator('strong')).toHaveText(TOTAL)
  await expect(chips).toHaveCount(0)
  await expect(page).not.toHaveURL(/[?&]v=1/)
})

test('a shared URL with unknown params and values is restored safely', async ({ page }) => {
  await page.goto('./?v=1&sex=female,not-a-sex&age=oops&foo=bar&country=DEU,XXX')
  await expect(page.getByTestId('filter-live-count')).toContainText(`of ${TOTAL} samples`)
  await expect(page.getByRole('button', { name: 'Remove filter Sex: Female' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Remove filter Country: Germany' })).toBeVisible()
  await expect(page.getByTestId('active-filters').getByRole('listitem')).toHaveCount(2)
  // Invalid parts are dropped from the URL, foreign params are kept.
  await expect(page).toHaveURL(/\?view=explore&foo=bar&v=1&sex=female&country=DEU$/)
})

test('study options link to their ENA record and PubMed page', async ({ page }) => {
  await page.goto('./?view=explore')
  expect(await selectedCount(page)).toBe(TOTAL)

  const study = page.getByRole('combobox', { name: 'Study (BioProject)' })
  await study.fill('PRJSYN0001')
  const listbox = page.getByRole('listbox', { name: 'Study (BioProject)' })
  await expect(listbox.getByRole('option', { name: /SynthStudy01_2023/ })).toBeVisible()

  const ena = listbox.getByRole('link', { name: 'ENA record for PRJSYN0001' })
  await expect(ena).toHaveAttribute('href', 'https://www.ebi.ac.uk/ena/browser/view/PRJSYN0001')
  const pubmed = listbox.getByRole('link', { name: 'PubMed 99000001' })
  await expect(pubmed).toHaveAttribute('href', 'https://pubmed.ncbi.nlm.nih.gov/99000001/')
  await expect(pubmed).toHaveAttribute('target', '_blank')
})
