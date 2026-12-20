import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

// Automated accessibility check (#95): axe-core with the WCAG 2.2 A/AA rules on the landing, the
// dashboard in both themes, the Download modal and the Ask panel, on the synthetic dataset.
// A rule is only ever excluded for one element, with the reason next to it.
test.use({ viewport: { width: 1440, height: 1000 } })

const TOTAL = '5,000'
const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

/** Runs axe on the page and fails with a readable list of the violations. */
/** The parts of a Web Animation used here (the e2e config has no DOM lib). */
interface RunningAnimation {
  effect: { getComputedTiming(): { iterations?: number } } | null
  finished: Promise<unknown>
}

async function expectNoViolations(page: Page) {
  // Let fades and transitions finish: a half-faded element gives false contrast failures.
  await page.locator('html').evaluate((html) =>
    Promise.all(
      html.ownerDocument
        .getAnimations()
        .filter((a: RunningAnimation) => a.effect?.getComputedTiming().iterations !== Infinity)
        .map((a: RunningAnimation) => a.finished.catch(() => {})),
    ),
  )
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze()
  const summary = violations.map(
    (v) =>
      `${v.id} (${v.impact}): ${v.help}\n  ${v.nodes.map((n) => `${n.target.join(' ')}: ${n.failureSummary}`).join('\n  ')}`,
  )
  expect(summary, summary.join('\n')).toEqual([])
}

async function dashboard(page: Page, url = './?view=explore') {
  await page.goto(url)
  await expect(page.getByTestId('filter-live-count')).toContainText(`${TOTAL} of ${TOTAL} samples`)
  await expect(page.getByTestId('data-loading')).toHaveCount(0)
  await expect(page.getByTestId('world-map-chart').locator('canvas')).toBeVisible()
}

async function theme(page: Page, name: 'Dark' | 'Paper') {
  const button = page.getByRole('group', { name: 'Theme' }).getByRole('button', { name })
  await button.click()
  await expect(button).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('html')).toHaveAttribute('data-theme', name.toLowerCase())
}

test('the landing, after the intro is skipped', async ({ page }) => {
  await page.goto('./')
  await expect(page.getByTestId('landing')).toBeVisible()
  await page.getByRole('button', { name: 'Skip intro' }).click()
  await expect(page.getByTestId('hero-map').locator('[data-intro]')).toHaveAttribute(
    'data-intro',
    'done',
  )
  await expectNoViolations(page)
})

test.describe('the dashboard', () => {
  test.use({ reducedMotion: 'reduce' })

  test('in the dark theme', async ({ page }) => {
    await dashboard(page)
    await theme(page, 'Dark')
    await expectNoViolations(page)
  })

  test('in the paper theme', async ({ page }) => {
    await dashboard(page)
    await theme(page, 'Paper')
    await expectNoViolations(page)
  })

  test('with the Download modal open', async ({ page }) => {
    await dashboard(page)
    await page
      .getByRole('region', { name: 'Export' })
      .getByRole('button', { name: /^Download / })
      .click()
    await expect(page.getByRole('dialog', { name: 'Download selection' })).toBeVisible()
    await expectNoViolations(page)
  })

  test('with the Ask panel, on the consent screen and after one turn', async ({ page }) => {
    await dashboard(page, './?view=explore&askModel=fake')
    await page.getByRole('button', { name: 'Ask in plain English' }).click()
    await expect(page.getByTestId('ask-consent')).toBeVisible()
    await expectNoViolations(page)

    await page.getByRole('button', { name: 'Download model' }).click()
    const input = page.getByRole('textbox', { name: 'Ask a question about the samples' })
    await expect(input).toBeFocused()
    await input.fill('Women from Germany')
    await input.press('Enter')
    await expect(page.getByTestId('ask-turn')).toHaveCount(1)
    await expect(page.getByTestId('filter-live-count').locator('strong')).not.toHaveText(TOTAL)
    await expectNoViolations(page)
  })
})
