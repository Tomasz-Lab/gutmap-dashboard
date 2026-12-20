import { expect, test } from '@playwright/test'

test('home page loads', async ({ page }) => {
  await page.goto('./?view=explore')
  await expect(page).toHaveTitle('gutMAP dashboard')
  await expect(page.getByRole('heading', { name: 'gutMAP dashboard' })).toBeVisible()
})

test.describe('desktop layout', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('shows all main regions with the filter column always open', async ({ page }) => {
    await page.goto('./?view=explore')
    await expect(page.getByRole('banner')).toBeVisible()
    await expect(page.getByRole('main')).toBeVisible()
    await expect(page.getByRole('region', { name: 'Summary' })).toBeVisible()
    await expect(page.getByRole('complementary', { name: 'Filters' })).toBeVisible()
    await expect(page.getByTestId('panel-map')).toBeVisible()
    await expect(page.getByTestId('plots')).toBeVisible()
    await expect(page.getByTestId('panel-table')).toBeAttached()
    await expect(page.getByRole('region', { name: 'Export' })).toBeInViewport()
    await expect(page.getByTestId('filter-drawer-toggle')).toBeHidden()

    // Filter column sits left of the map.
    const filters = await page.getByTestId('filter-drawer').boundingBox()
    const map = await page.getByTestId('panel-map').boundingBox()
    expect(filters!.x + filters!.width).toBeLessThanOrEqual(map!.x)
  })
})

test.describe('tablet layout', () => {
  test.use({ viewport: { width: 800, height: 1000 } })

  test('filter panel is a drawer toggled by a button', async ({ page }) => {
    await page.goto('./?view=explore')
    const toggle = page.getByRole('button', { name: 'Filters', exact: true })
    const drawer = page.getByRole('complementary', { name: 'Filters' })

    await expect(toggle).toBeVisible()
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await expect(drawer).toBeHidden()

    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await expect(drawer).toBeVisible()
    await expect(drawer.getByRole('heading', { name: 'Filters' })).toBeVisible()

    await page.keyboard.press('Escape')
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await expect(drawer).toBeHidden()
    await expect(toggle).toBeFocused()
  })
})
