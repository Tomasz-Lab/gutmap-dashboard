import { expect, test, type Page } from '@playwright/test'

// Dark/Paper theme switch (ADR 0014, #138).
test.use({ viewport: { width: 1440, height: 900 } })

const DARK_BG = 'rgb(15, 16, 18)'
const PAPER_BG = 'rgb(244, 242, 236)'
const html = (page: Page) => page.locator('html')
const body = (page: Page) => page.locator('body')

test('the dashboard opens dark, even with a light OS setting', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('./?view=explore')
  await expect(html(page)).toHaveAttribute('data-theme', 'dark')
  await expect(body(page)).toHaveCSS('background-color', DARK_BG)
  const group = page.getByRole('group', { name: 'Theme' })
  await expect(group.getByRole('button', { name: 'Dark' })).toHaveAttribute('aria-pressed', 'true')
})

test('Paper applies at once, survives a reload and is set before the first paint', async ({
  page,
}) => {
  await page.goto('./?view=explore')
  const group = page.getByRole('group', { name: 'Theme' })
  await group.getByRole('button', { name: 'Paper' }).click()
  await expect(group.getByRole('button', { name: 'Paper' })).toHaveAttribute('aria-pressed', 'true')
  await expect(html(page)).toHaveAttribute('data-theme', 'paper')
  await expect(body(page)).toHaveCSS('background-color', PAPER_BG)

  // The inline script in index.html sets the attribute before any module runs.
  await page.reload({ waitUntil: 'domcontentloaded' })
  expect(await html(page).getAttribute('data-theme')).toBe('paper')
  await expect(group.getByRole('button', { name: 'Paper' })).toHaveAttribute('aria-pressed', 'true')

  await group.getByRole('button', { name: 'Dark' }).click()
  await expect(body(page)).toHaveCSS('background-color', DARK_BG)
})

test('the theme switch works with the keyboard', async ({ page }) => {
  await page.goto('./?view=explore')
  const paper = page.getByRole('button', { name: 'Paper' })
  await paper.focus()
  await page.keyboard.press('Enter')
  await expect(paper).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Space')
  await expect(paper).toHaveAttribute('aria-pressed', 'true')
})

test('the landing stays dark under the paper theme', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('gutmap-theme', 'paper'))
  await page.goto('./')
  const landing = page.getByTestId('landing')
  await expect(landing).toBeVisible()
  await expect(landing).toHaveCSS('background-color', DARK_BG)
  await expect(body(page)).toHaveCSS('background-color', DARK_BG)
})
