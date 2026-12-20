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
    .filter({ hasText: /samples? · / })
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
    // The map ignores the country filter: the tooltip share stays relative to all samples.
    await page.mouse.move(point.x, point.y + 1)
    await expect(chart.getByText(/of selection/)).not.toContainText('100%')

    await page.mouse.click(point.x, point.y)
    await expect(countries).toHaveText(before!)
    await expect(samples).toContainText('5,000')
  })
})
