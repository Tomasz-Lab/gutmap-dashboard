import { expect, test, type Page } from '@playwright/test'

// Landing → dashboard handover (#105): the landing preloads the data in the shared worker
// client, so the dashboard opens without downloading samples.parquet again.
test.use({ viewport: { width: 1440, height: 1000 } })

const TOTAL = '5,000'

/** Counts samples.parquet requests (the worker's requests are page requests in Chromium). */
function countParquetRequests(page: Page) {
  const counter = { count: 0 }
  page.on('request', (request) => {
    if (/\/samples\.parquet(\?|$)/.test(request.url())) counter.count += 1
  })
  return counter
}

async function dashboardReady(page: Page, selected = TOTAL) {
  await expect(page.getByRole('heading', { level: 1, name: 'gutMAP dashboard' })).toBeVisible()
  await expect(page.getByTestId('filter-live-count')).toContainText(
    `${selected} of ${TOTAL} samples`,
  )
}

test('the landing preloads the data; the dashboard opens without loading them again', async ({
  page,
}) => {
  const parquet = countParquetRequests(page)
  const preloaded = page.waitForResponse(/\/samples\.parquet(\?|$)/)
  await page.goto('./')
  await expect(page.getByTestId('landing')).toBeVisible()
  await preloaded
  expect(parquet.count).toBe(1)

  await page.getByRole('button', { name: 'Start exploring' }).click()
  await expect(page).toHaveURL(/\?view=explore$/)
  await dashboardReady(page)
  expect(parquet.count).toBe(1)

  // Back and forward keep the same worker: no reload of the data.
  await page.goBack()
  await expect(page.getByTestId('landing')).toBeVisible()
  await page.goForward()
  await dashboardReady(page)
  expect(parquet.count).toBe(1)
})

test('a country click reuses the preloaded data and applies its filter', async ({ page }) => {
  const parquet = countParquetRequests(page)
  const preloaded = page.waitForResponse(/\/samples\.parquet(\?|$)/)
  await page.goto('./')
  await preloaded
  await page
    .getByTestId('hero-map')
    .getByRole('button', { name: /Germany/ })
    .click()
  await expect(page).toHaveURL(/\?view=explore&v=1&country=DEU$/)
  await expect(page.getByRole('button', { name: 'Remove filter Country: Germany' })).toBeVisible()
  await expect(page.getByTestId('filter-live-count')).not.toContainText(`${TOTAL} of ${TOTAL}`)
  await expect(page.getByTestId('filter-live-count')).toContainText(`of ${TOTAL} samples`)
  expect(parquet.count).toBe(1)
})

test('a failed preload falls back to a normal load on entry', async ({ page }) => {
  let failed = false
  await page.route(/\/samples\.parquet(\?|$)/, async (route) => {
    if (!failed) {
      failed = true
      await route.fulfill({ status: 503, body: 'unavailable' })
      return
    }
    await route.continue()
  })
  const parquet = countParquetRequests(page)
  await page.goto('./')
  await expect.poll(() => failed).toBe(true)
  await page.getByRole('button', { name: 'Start exploring' }).click()
  await dashboardReady(page)
  expect(parquet.count).toBe(2)
})

test('a shared link cold-loads the dashboard, and back/forward keeps its data', async ({
  page,
}) => {
  const parquet = countParquetRequests(page)
  await page.goto('./?v=1&sex=female')
  await expect(page.getByTestId('landing')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Remove filter Sex: Female' })).toBeVisible()
  await expect(page.getByTestId('filter-live-count')).toContainText(`of ${TOTAL} samples`)
  expect(parquet.count).toBe(1)

  // Back to the landing (a fresh tab history has nothing before the shared link, so open the
  // landing as a new entry first), then into the dashboard again: still one download.
  await page.evaluate(`
    window.history.pushState(null, '', window.location.pathname)
    window.dispatchEvent(new PopStateEvent('popstate'))
  `)
  await expect(page.getByTestId('landing')).toBeVisible()
  await page.getByRole('button', { name: 'Start exploring' }).click()
  await dashboardReady(page)
  expect(parquet.count).toBe(1)
})

// Counts `document.startViewTransition` calls (e2e code has no DOM types, so plain JS).
const COUNT_TRANSITIONS = `
  window.__transitions = 0
  const original = document.startViewTransition?.bind(document)
  if (original) {
    document.startViewTransition = (cb) => {
      window.__transitions += 1
      return original(cb)
    }
  }
`

async function transitions(page: Page): Promise<number> {
  return (await page.evaluate('window.__transitions')) as number
}

test('Start exploring uses a view transition when motion is allowed', async ({ page }) => {
  await page.addInitScript({ content: COUNT_TRANSITIONS })
  await page.goto('./')
  await page.getByRole('button', { name: 'Start exploring' }).click()
  await dashboardReady(page)
  expect(await transitions(page)).toBe(1)
})

test.describe('with reduced motion', () => {
  test.use({ reducedMotion: 'reduce' })

  test('Start exploring switches without a view transition', async ({ page }) => {
    await page.addInitScript({ content: COUNT_TRANSITIONS })
    await page.goto('./')
    await page.getByRole('button', { name: 'Start exploring' }).click()
    await dashboardReady(page)
    expect(await transitions(page)).toBe(0)
  })
})

test('the landing loads the dashboard code (ECharts) only after the page has loaded', async ({
  page,
}) => {
  // #106: the dashboard chunk and ECharts come from the landing's idle preload, not the entry.
  const charts = page.waitForResponse(/\/assets\/charts-[^/]+\.js$/)
  await page.goto('./')
  await expect(page.getByTestId('landing')).toBeVisible()
  await charts
  const { loadEnd, chartsStart, dashboardStart } = await page.evaluate(() => {
    // Browser Performance API (the e2e types only know Node's `performance`).
    const perf = globalThis.performance as unknown as {
      getEntriesByType(type: string): { name: string; startTime: number; loadEventEnd: number }[]
    }
    const start = (re: RegExp) =>
      perf.getEntriesByType('resource').find((e) => re.test(e.name))?.startTime ?? -1
    return {
      loadEnd: perf.getEntriesByType('navigation')[0]!.loadEventEnd,
      chartsStart: start(/\/assets\/charts-[^/]+\.js$/),
      dashboardStart: start(/\/assets\/App-[^/]+\.js$/),
    }
  })
  expect(loadEnd).toBeGreaterThan(0)
  expect(dashboardStart).toBeGreaterThanOrEqual(loadEnd)
  expect(chartsStart).toBeGreaterThanOrEqual(loadEnd)
})
