import { expect, test } from '@playwright/test'

// Runs against the bundled synthetic build (`python -m pipeline build`).

const CHARTS = ['age', 'bmi', 'sex', 'antibiotics', 'health', 'study', 'depth']

test.describe('distribution plots', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('every panel shows a chart, not a placeholder', async ({ page }) => {
    await page.goto('./?view=explore')
    const plots = page.getByTestId('plots')
    await expect(plots.getByTestId('plot-completeness')).toBeVisible()
    for (const id of CHARTS) {
      const panel = page.getByTestId(`panel-plot-${id}`)
      await expect(panel.getByTestId(`plot-${id}`).locator('canvas').first()).toBeVisible()
    }
    await expect(plots.locator('[data-placeholder]')).toHaveCount(0)
    await expect(plots.getByTestId('chart-skeleton')).toHaveCount(0)
    await expect(plots.getByTestId('plot-empty')).toHaveCount(0)
  })

  test('health and study charts keep unknown and the vocabulary labels', async ({ page }) => {
    await page.goto('./?view=explore')
    const health = page.getByTestId('plot-health')
    await expect(health.getByRole('img', { name: /^Health state: \d+ bars/ })).toBeVisible()
    await expect(health.getByRole('list', { name: 'Health state colours' })).toContainText(
      'Healthy / control',
    )
    await expect(page.getByTestId('plot-study').getByRole('img')).toHaveAttribute(
      'aria-label',
      /^Samples per study: \d+ bars, 5,000 samples$/,
    )
  })

  test('completeness lists fields by their column labels', async ({ page }) => {
    await page.goto('./?view=explore')
    const list = page.getByTestId('plot-completeness')
    await expect(list.getByRole('listitem', { name: /^Age: \d+% known/ })).toBeVisible()
    await expect(list.getByRole('listitem', { name: /^Run accession/ })).toHaveCount(0)
  })
})
