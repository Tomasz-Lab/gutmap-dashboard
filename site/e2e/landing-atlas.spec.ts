import { expect, test, type Page } from '@playwright/test'

// The landing's sample atlas (ADR 0011) on the synthetic data: 5,000 samples, 26 countries,
// 40 studies, 44.2 Tbp (summary.json + landing.json from `python -m pipeline build`).
test.use({ viewport: { width: 1440, height: 900 } })

const figure = (page: Page) => page.getByTestId('hero-map').locator('[data-intro]')

/** The number drawn on screen (the screen-reader copy is always final). */
const shown = (page: Page, key: string) =>
  page.getByTestId(`headline-${key}`).locator('[aria-hidden="true"]')

async function finalCounters(page: Page) {
  await expect(shown(page, 'samples')).toHaveText('5,000')
  await expect(shown(page, 'countries')).toHaveText('26')
  await expect(shown(page, 'studies')).toHaveText('40')
  await expect(shown(page, 'bases')).toHaveText('44.2')
}

test('serves landing.json listed in the manifest', async ({ request }) => {
  const manifest = (await (await request.get('data/manifest.json')).json()) as {
    files: { landing?: string }
  }
  expect(manifest.files.landing).toBe('landing.json')
  const landing = (await (await request.get(`data/${manifest.files.landing}`)).json()) as {
    samples: number
    studies: unknown[]
    points: { count: number }
  }
  expect(landing.samples).toBe(5000)
  expect(landing.studies).toHaveLength(40)
  expect(landing.points.count).toBe(5000)
})

test('the intro counts up and can be skipped', async ({ page }) => {
  await page.goto('./')
  await expect(figure(page)).toHaveAttribute('data-intro', 'running')
  // screen readers get the final numbers from the start
  await expect(page.getByTestId('headline-samples')).toContainText('5,000')
  await page.getByRole('button', { name: 'Skip intro' }).click()
  await expect(figure(page)).toHaveAttribute('data-intro', 'done')
  await expect(page.getByRole('button', { name: 'Skip intro' })).toHaveCount(0)
  await finalCounters(page)
  await expect(page.getByText('Fig. 1')).toBeVisible()
  await expect(
    page.getByText(/Bases sequenced leaves out 20 runs without a base count/),
  ).toBeVisible()
})

test('the intro ends by itself on the final numbers', async ({ page }) => {
  await page.goto('./')
  await expect(figure(page)).toHaveAttribute('data-intro', 'running')
  await expect(figure(page)).toHaveAttribute('data-intro', 'done', { timeout: 10_000 })
  await finalCounters(page)
})

test('Go to country opens the inspector; its button opens the filtered dashboard', async ({
  page,
}) => {
  await page.goto('./')
  await page.getByRole('combobox', { name: 'Go to country' }).selectOption('DEU')
  const inspector = page.getByRole('complementary', { name: 'Selection' })
  await expect(inspector.getByRole('heading', { name: 'Germany' })).toBeVisible()
  await expect(inspector).toContainText('1,169')
  await expect(page.getByRole('list', { name: 'Zoom level' }).getByText('Studies')).toHaveAttribute(
    'aria-current',
    'step',
  )
  await inspector.getByRole('link', { name: 'Open Germany in dashboard' }).click()
  await expect(page).toHaveURL(/\?view=explore&v=1&country=DEU$/)
  await expect(page.getByRole('button', { name: 'Remove filter Country: Germany' })).toBeVisible()
})

test('a study in the inspector opens the dashboard filtered to that study', async ({ page }) => {
  await page.goto('./')
  await page.getByRole('combobox', { name: 'Go to country' }).selectOption('DEU')
  const inspector = page.getByRole('complementary', { name: 'Selection' })
  const study = inspector
    .getByRole('list', { name: 'Largest studies in Germany' })
    .getByRole('button')
    .first()
  const accession = ((await study.locator('span').first().textContent()) ?? '').trim()
  expect(accession).toMatch(/^PRJSYN\d+$/)
  await study.click()
  await expect(inspector.getByRole('heading', { name: accession })).toBeVisible()
  await inspector.getByRole('link', { name: 'Open study in dashboard' }).click()
  await expect(page).toHaveURL(new RegExp(`\\?view=explore&v=1&study=${accession}$`))
})

test('the figure works with the keyboard: Enter opens the selection', async ({ page }) => {
  await page.goto('./')
  await page.getByRole('combobox', { name: 'Go to country' }).selectOption('SWE')
  await expect(page.getByRole('heading', { name: 'Sweden' })).toBeVisible()
  const canvas = page.locator('canvas')
  await canvas.focus()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('heading', { name: 'Sweden' })).toHaveCount(0)
  await page.getByRole('combobox', { name: 'Go to country' }).selectOption('SWE')
  await canvas.focus()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\?view=explore&v=1&country=SWE$/)
})

test('clicking a country on the map selects it; Enter then opens it', async ({ page }) => {
  await page.goto('./')
  await page.getByRole('button', { name: 'Skip intro' }).click()
  const canvas = page.locator('canvas')
  const box = (await canvas.boundingBox())!
  // Plot rectangle (canvas px) as reported by the engine (e2e code has no DOM types).
  const [px, py, pw, ph] = (await figure(page).evaluate(
    `['--px', '--py', '--pw', '--ph'].map((v) => parseFloat(getComputedStyle(document.querySelector('[data-intro]')).getPropertyValue(v)))`,
  )) as [number, number, number, number]
  // Natural Earth I at the default view: Brazil's interior is about 31% across, 62% down.
  await page.mouse.click(box.x + px + pw * 0.315, box.y + py + ph * 0.62)
  await expect(page.getByRole('heading', { name: 'Brazil' })).toBeVisible()
  await expect(page).toHaveURL(/\/gutmap-dashboard\/$/)
  await canvas.focus()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\?view=explore&v=1&country=BRA$/)
})

test.describe('with reduced motion', () => {
  test.use({ reducedMotion: 'reduce' })

  test('shows the final state at once, without an intro', async ({ page }) => {
    await page.goto('./')
    await expect(page.getByText('Fig. 1')).toBeVisible()
    await expect(figure(page)).toHaveAttribute('data-intro', 'done')
    await expect(page.getByRole('button', { name: 'Skip intro' })).toHaveCount(0)
    await finalCounters(page)
  })
})

test.describe('on a narrow screen', () => {
  test.use({ viewport: { width: 420, height: 860 } })

  test('the counters end on the final numbers and Table 1 opens the dashboard', async ({
    page,
  }) => {
    await page.goto('./')
    await finalCounters(page)
    await page
      .getByTestId('hero-map')
      .getByRole('button', { name: /Germany/ })
      .click()
    await expect(page).toHaveURL(/\?view=explore&v=1&country=DEU$/)
  })
})
