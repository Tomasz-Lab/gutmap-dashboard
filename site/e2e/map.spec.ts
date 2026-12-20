import { expect, test, type Locator, type Page } from '@playwright/test'

// Runs against the bundled synthetic build (`python -m pipeline build`).

/**
 * Finds a point on the map canvas inside the country named `name`: hovers a coarse grid around
 * `guess` (fractions of the chart box) until the ECharts tooltip names that country.
 */
async function findCountry(page: Page, chart: Locator, name: string, guess: [number, number]) {
  const box = (await chart.boundingBox())!
  const tooltip = chart
    .locator('div')
    .filter({ hasText: /\d samples?\b/ })
    .last()
  for (let ring = 0; ring <= 4; ring++) {
    for (let dx = -ring; dx <= ring; dx++) {
      for (let dy = -ring; dy <= ring; dy++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue
        const x = box.x + box.width * guess[0] + dx * 12
        const y = box.y + box.height * guess[1] + dy * 12
        await page.mouse.move(x, y)
        const text = await tooltip.textContent({ timeout: 300 }).catch(() => null)
        if (text?.startsWith(name)) return { x, y }
      }
    }
  }
  throw new Error(`could not find ${name} on the map`)
}

test.describe('world map', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('renders the choropleth with a colour bar and a scale switch', async ({ page }) => {
    await page.goto('./?view=explore')
    const panel = page.getByTestId('panel-map')
    const chart = panel.getByTestId('world-map-chart')
    await expect(chart.locator('canvas')).toBeVisible()
    await expect(chart).toHaveAttribute('aria-label', /countries have samples/)
    await expect(panel.getByTestId('chart-skeleton')).toHaveCount(0)

    const scale = panel.getByRole('group', { name: 'Colour scale' })
    await expect(scale.getByRole('button', { name: 'Log' })).toHaveAttribute('aria-pressed', 'true')
    await scale.getByRole('button', { name: 'Linear' }).click()
    await expect(chart).toHaveAttribute('aria-label', /linear colour scale/)
  })

  test('clicking a country filters by it and clicking again clears it', async ({ page }) => {
    await page.goto('./?view=explore')
    const chart = page.getByTestId('world-map-chart')
    await expect(chart.locator('canvas')).toBeVisible()
    const samples = page.getByTestId('counter-samples')
    const countries = page.getByTestId('counter-countries')
    await expect(samples).toContainText('5,000')
    const before = await countries.textContent()

    const point = await findCountry(page, chart, 'United States of America', [0.22, 0.36])
    await page.mouse.click(point.x, point.y)
    await expect(countries).toHaveText(/Countries\s*1$/)
    // Filtered: "N of 5,000", so check the number before "of".
    await expect(samples.locator('dd')).not.toHaveText(/^5,000/)
    // Only the selected country is coloured, with its count under all filters (#159): the
    // tooltip count equals the samples counter and is the whole selection.
    const selectedCount = (await samples.locator('dd').textContent())!.split(' of ')[0]!.trim()
    await page.mouse.move(point.x, point.y + 1)
    await expect(chart.getByText(/of selection/)).toContainText(`${selectedCount} samples · 100%`)
    await expect(page.getByTestId('map-selected-note')).toBeVisible()

    await page.mouse.click(point.x, point.y)
    await expect(countries).toHaveText(before!)
    await expect(samples).toContainText('5,000')
  })

  test('with a country filter, other countries can still be added from the map', async ({
    page,
  }) => {
    await page.goto('./?view=explore&v=1&country=USA')
    const chart = page.getByTestId('world-map-chart')
    await expect(chart.locator('canvas')).toBeVisible()
    await expect(chart).toHaveAttribute('aria-label', /showing the 1 selected country/)
    const countries = page.getByTestId('counter-countries')
    await expect(countries).toHaveText(/Countries\s*1$/)

    // China is not selected: plain land, but its tooltip says what it would add.
    const point = await findCountry(page, chart, 'China', [0.74, 0.38])
    await expect(chart.getByText(/Click to add/)).toContainText(/Click to add · [\d,]+ samples/)
    await page.mouse.click(point.x, point.y)
    await expect(countries).toHaveText(/Countries\s*2$/)
    await page.mouse.move(point.x, point.y + 1)
    await expect(chart.getByText(/of selection/)).toBeVisible()
    await expect(chart).toHaveAttribute('aria-label', /showing the 2 selected countries/)

    // The table lists the selection first, then what the other countries would add.
    await page.getByRole('button', { name: 'View as table' }).click()
    const table = page.getByTestId('map-table')
    await expect(table.getByRole('row').nth(1)).toContainText('(filtered)')
    await expect(table.getByTestId('map-table-addable')).toContainText('Not selected')
  })
})
