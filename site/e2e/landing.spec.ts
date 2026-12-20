import { expect, test, type Page } from '@playwright/test'

// Landing ↔ dashboard handover (ADR 0010) on the synthetic dataset: 5,000 samples, 40 studies,
// 26 countries (summary.json from `python -m pipeline build`).
test.use({ viewport: { width: 1440, height: 1000 } })

const TOTAL = '5,000'

async function dashboardLoaded(page: Page, selected = TOTAL) {
  await expect(page.getByRole('heading', { level: 1, name: 'gutMAP dashboard' })).toBeVisible()
  await expect(page.getByTestId('filter-live-count')).toContainText(
    `${selected} of ${TOTAL} samples`,
  )
}

test('serves summary.json listed in the manifest', async ({ request }) => {
  const manifest = (await (await request.get('data/manifest.json')).json()) as {
    files: { summary?: string }
  }
  expect(manifest.files.summary).toBe('summary.json')
  const summary = (await (await request.get(`data/${manifest.files.summary}`)).json()) as {
    samples: number
    studies: number
    countries: number
  }
  expect(summary).toMatchObject({ samples: 5000, studies: 40, countries: 26 })
})

test('the site root shows the landing with numbers from summary.json', async ({ page }) => {
  await page.goto('./')
  await expect(page.getByTestId('landing')).toBeVisible()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('gutMAP')
  await expect(page.getByTestId('headline-samples')).toContainText(TOTAL)
  await expect(page.getByTestId('headline-studies')).toContainText('40')
  await expect(page.getByTestId('headline-countries')).toContainText('26')
  await expect(page.getByRole('button', { name: 'Start exploring' })).toBeVisible()
})

test('Start exploring opens the dashboard; back returns to the landing', async ({ page }) => {
  await page.goto('./')
  await page.getByRole('button', { name: 'Start exploring' }).click()
  await expect(page).toHaveURL(/\/gutmap-dashboard\/\?view=explore$/)
  await dashboardLoaded(page)

  await page.goBack()
  await expect(page.getByTestId('landing')).toBeVisible()
  await expect(page).toHaveURL(/\/gutmap-dashboard\/$/)

  await page.goForward()
  await dashboardLoaded(page)
  // A reload keeps the current view.
  await page.reload()
  await dashboardLoaded(page)
})

test('a country on the landing opens the filtered dashboard and keeps the filter', async ({
  page,
}) => {
  await page.goto('./')
  await page
    .getByTestId('hero-map')
    .getByRole('button', { name: /Germany/ })
    .click()
  await expect(page).toHaveURL(/\?view=explore&v=1&country=DEU$/)
  const chip = page.getByRole('button', { name: 'Remove filter Country: Germany' })
  await expect(chip).toBeVisible()
  // The URL sync (300 ms debounce) must not drop the filter it was opened with.
  await page.waitForTimeout(600)
  await expect(page).toHaveURL(/\?view=explore&v=1&country=DEU$/)

  await page.goBack()
  await expect(page.getByTestId('landing')).toBeVisible()
  await page.goForward()
  await expect(chip).toBeVisible()
  await page.waitForTimeout(600)
  await expect(page).toHaveURL(/\?view=explore&v=1&country=DEU$/)
})

test('a shared filter link opens the dashboard directly', async ({ page }) => {
  await page.goto('./?v=1&sex=female')
  await expect(page.getByTestId('landing')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Remove filter Sex: Female' })).toBeVisible()
  await expect(page).toHaveURL(/\?view=explore&v=1&sex=female$/)

  // Clearing every filter keeps the dashboard on reload.
  await page.getByRole('button', { name: 'Reset all' }).click()
  await expect(page).toHaveURL(/\?view=explore$/)
  await page.reload()
  await dashboardLoaded(page)
})
