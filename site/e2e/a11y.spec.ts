import { expect, test, type Locator, type Page } from '@playwright/test'

// Keyboard-only use of the dashboard on the synthetic dataset (5,000 rows).
test.use({ viewport: { width: 1440, height: 1000 } })

const TOTAL = '5,000'

async function loaded(page: Page) {
  await page.goto('./?view=explore')
  await expect(page.getByTestId('filter-live-count')).toContainText(`${TOTAL} of ${TOTAL} samples`)
}

/** Presses Tab until `target` has focus (fails after `max` presses), like a keyboard user. */
async function tabTo(page: Page, target: Locator, max = 60) {
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab')
    if (await target.evaluate((el) => el === el.ownerDocument.activeElement)) return
  }
  throw new Error(`could not reach ${target} with Tab`)
}

const counter = (page: Page) => page.getByTestId('filter-live-count').locator('strong')
const announcer = (page: Page) => page.getByTestId('selection-announcer')

test('the skip link is the first stop and moves focus to the results', async ({ page }) => {
  await loaded(page)
  await page.keyboard.press('Tab')
  const skip = page.getByRole('link', { name: 'Skip to results' })
  await expect(skip).toBeFocused()
  await expect(skip).toBeInViewport()
  await page.keyboard.press('Enter')
  await expect(page.locator('main#main')).toBeFocused()
  // The next Tab continues inside the results, not back in the filters.
  await page.keyboard.press('Tab')
  await expect(page.locator('main#main :focus')).toHaveCount(1)
})

test('controls under the loading status cannot be reached with Tab until the data are in', async ({
  page,
}) => {
  // Hold the sample data so the loading status stays up.
  let release!: () => void
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.context().route(/\/samples\.parquet(\?|$)/, async (route) => {
    await held
    await route.continue()
  })
  await page.goto('./?view=explore')
  await expect(page.getByTestId('data-loading')).toBeVisible()
  const linear = page.getByRole('button', { name: 'Linear' })
  await expect(linear).toBeAttached()
  const results = page.getByTestId('results')

  // The map's scale toggle sits under the status: no Tab stop, and it cannot take focus.
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press('Tab')
    expect(await results.evaluate((el) => el.contains(el.ownerDocument.activeElement))).toBe(false)
  }
  await linear.focus()
  await expect(linear).not.toBeFocused()

  release()
  await expect(page.getByTestId('data-loading')).toHaveCount(0)
  await expect(counter(page)).toHaveText(TOTAL)
  await page.locator('body').focus()
  await tabTo(page, linear, 120)
  await expect(linear).toBeFocused()
})

test('filters work with the keyboard alone and the selection is announced', async ({ page }) => {
  await loaded(page)
  await expect(announcer(page)).toHaveText('')

  // Checkbox: Tab to it, Space toggles it, the counter and the live region follow.
  const female = page.getByRole('group', { name: 'Sex' }).getByRole('checkbox', { name: /^Female/ })
  await tabTo(page, female)
  await page.keyboard.press('Space')
  await expect(female).toBeChecked()
  await expect(counter(page)).not.toHaveText(TOTAL)
  const afterSex = (await counter(page).textContent()) ?? ''
  await expect(announcer(page)).toHaveText(`${afterSex} of ${TOTAL} samples selected`)

  // Range slider: ArrowRight and End move the thumb.
  const bmiMin = page.getByRole('slider', { name: 'BMI minimum' })
  await tabTo(page, bmiMin)
  const before = Number(await bmiMin.getAttribute('aria-valuenow'))
  await page.keyboard.press('ArrowRight')
  await expect(bmiMin).not.toHaveAttribute('aria-valuenow', String(before))
  expect(Number(await bmiMin.getAttribute('aria-valuenow'))).toBeGreaterThan(before)
  const chips = page.getByTestId('active-filters')
  await expect(chips.getByText(/^BMI: /)).toBeVisible()

  // Chips: removing one with the keyboard keeps the focus on the next chip.
  const removeSex = page.getByRole('button', { name: 'Remove filter Sex: Female' })
  await removeSex.focus()
  await page.keyboard.press('Enter')
  await expect(removeSex).toHaveCount(0)
  await expect(female).not.toBeChecked()
  const removeBmi = page.getByRole('button', { name: /^Remove filter BMI/ })
  await expect(removeBmi).toBeFocused()

  // The last chip: focus lands on the Filters heading, not on <body>.
  await page.keyboard.press('Enter')
  await expect(chips).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Filters' })).toBeFocused()
  await expect(counter(page)).toHaveText(TOTAL)
  await expect(announcer(page)).toHaveText(`${TOTAL} of ${TOTAL} samples selected`)
})

test('the multi-select opens, picks and closes with the keyboard', async ({ page }) => {
  await loaded(page)
  const combo = page.getByRole('combobox', { name: /Health state/ })
  await tabTo(page, combo)
  await page.keyboard.press('ArrowDown')
  await expect(combo).toHaveAttribute('aria-expanded', 'true')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('active-filters')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(combo).toHaveAttribute('aria-expanded', 'false')
  await expect(counter(page)).not.toHaveText(TOTAL)
})

test('table, map and column controls are operable with the keyboard', async ({ page }) => {
  await loaded(page)

  // Map scale toggle.
  const linear = page.getByRole('button', { name: 'Linear' })
  await linear.focus()
  await page.keyboard.press('Enter')
  await expect(linear).toHaveAttribute('aria-pressed', 'true')

  // Map as a table.
  const mapTable = page.getByRole('button', { name: 'View as table' })
  await mapTable.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('table', { name: 'Samples by country' })).toBeVisible()

  // Column picker: opens with Enter, closes with Escape and returns the focus.
  const columns = page.getByRole('button', { name: /^Columns/ })
  await columns.focus()
  await page.keyboard.press('Enter')
  await expect(columns).toHaveAttribute('aria-expanded', 'true')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Escape')
  await expect(columns).toHaveAttribute('aria-expanded', 'false')
  await expect(columns).toBeFocused()

  // Sortable header.
  const sort = page.getByRole('columnheader', { name: /Run accession/ }).getByRole('button')
  await sort.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('columnheader', { name: /Run accession/ })).not.toHaveAttribute(
    'aria-sort',
    'none',
  )
})

test('charts have an accessible name and a text description', async ({ page }) => {
  await loaded(page)
  const health = page.getByTestId('plot-health').getByRole('img')
  await expect(health).toHaveAccessibleName(/^Health state: \d+ bars/)
  await expect(health).toHaveAccessibleDescription(/healthy [\d,]+/)
  const age = page.getByTestId('plot-age')
  await expect(age).toHaveAccessibleDescription(/Most samples in/)
})
