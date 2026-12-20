import { expect, test, type Page } from '@playwright/test'

// Ask mode with the rule-based fake model (`?askModel=fake`, see features/ask/fakeModel.ts) on
// the synthetic dataset (5,000 rows): no download, no WebGPU.
test.use({ viewport: { width: 1440, height: 1000 } })

const TOTAL = '5,000'
const counter = (page: Page) => page.getByTestId('filter-live-count').locator('strong')
const chips = (page: Page) => page.getByTestId('active-filters')

async function open(page: Page, model = 'fake') {
  await page.goto(`./?view=explore&askModel=${model}`)
  await expect(page.getByTestId('filter-live-count')).toContainText(`${TOTAL} of ${TOTAL} samples`)
}

async function startAsk(page: Page) {
  await page.getByRole('button', { name: 'Ask in plain English' }).click()
  await expect(page.getByTestId('ask-consent')).toContainText('never leave this device')
  await page.getByRole('button', { name: 'Download model' }).click()
  const input = page.getByRole('textbox', { name: 'Ask a question about the samples' })
  await expect(input).toBeFocused()
  return input
}

async function ask(page: Page, question: string, turns: number) {
  const input = page.getByRole('textbox', { name: 'Ask a question about the samples' })
  await input.fill(question)
  await input.press('Enter')
  await expect(page.getByTestId('ask-turn')).toHaveCount(turns)
}

// The real model (#115, #118). CI has no GPU, so these never download anything: WebGPU is
// stubbed, and model hosts are blocked so a load can only fail.
const isLlmWorker = (url: string) => /\/llm\.worker[-.]/.test(url)

test('without WebGPU, Ask explains why and points to the filters', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'gpu', { get: () => undefined, configurable: true })
  })
  const llm: string[] = []
  page.on('request', (r) => isLlmWorker(r.url()) && llm.push(r.url()))
  await page.goto('./?view=explore')
  await expect(page.getByTestId('filter-live-count')).toContainText(`of ${TOTAL} samples`)
  await page.getByRole('button', { name: 'Ask in plain English' }).click()
  const notice = page.getByTestId('ask-unsupported')
  await expect(notice).toContainText('needs WebGPU')
  await expect(notice).toContainText('Chrome or Edge')
  await expect(page.getByTestId('ask-download')).toHaveCount(0)
  await page.getByTestId('ask-use-filters').click()
  await expect(page.locator('[data-testid^="filter-"] :focus')).toHaveCount(1)
  expect(llm).toEqual([])
})

test('the model worker loads only after consent, and a failed load offers a retry', async ({
  page,
  context,
}) => {
  // A WebGPU adapter with shader-f16, so the consent screen is shown.
  await page.addInitScript(() => {
    const adapter = { features: new Set(['shader-f16']), limits: {} }
    Object.defineProperty(Navigator.prototype, 'gpu', {
      get: () => ({ requestAdapter: async () => adapter }),
      configurable: true,
    })
  })
  await context.route(/huggingface\.co|\.hf\.co|raw\.githubusercontent\.com/, (route) =>
    route.abort(),
  )
  const llm: string[] = []
  page.on('request', (r) => isLlmWorker(r.url()) && llm.push(r.url()))
  await page.goto('./?view=explore')
  await expect(page.getByTestId('filter-live-count')).toContainText(`of ${TOTAL} samples`)
  await page.getByRole('button', { name: 'Ask in plain English' }).click()
  await expect(page.getByTestId('ask-consent')).toContainText('2.3 GB')
  await page.waitForTimeout(500)
  expect(llm).toEqual([])

  await page.getByRole('button', { name: 'Download model' }).click()
  await expect.poll(() => llm.length).toBeGreaterThan(0)
  const error = page.getByTestId('ask-error')
  await expect(error).toBeVisible({ timeout: 60_000 })
  await expect(error.getByTestId('ask-retry')).toBeVisible()
  await expect(error.getByTestId('ask-use-filters')).toBeVisible()
  // The dashboard keeps working.
  await expect(page.getByTestId('filter-live-count')).toContainText(`of ${TOTAL} samples`)
})

test('ask, refine, undo and start over; the sidebar stays in sync', async ({ page }) => {
  await open(page)
  await startAsk(page)

  await ask(page, 'Women from Germany', 1)
  await expect(page.getByTestId('ask-turn').first()).toContainText(
    'Set Sex to Female and set Country to Germany.',
  )
  await expect(chips(page).getByText('Sex: Female')).toBeVisible()
  await expect(chips(page).getByText(/Germany/)).toBeVisible()
  await expect(counter(page)).not.toHaveText(TOTAL)
  await expect(page).toHaveURL(/[?&]sex=female/)
  const women = await counter(page).textContent()

  // A follow-up refines the selection; the range leaves out unknown ages.
  await ask(page, 'same but older than 40', 2)
  await expect(page.getByTestId('ask-turn').nth(1)).toContainText('unknown excluded')
  await expect(chips(page).getByText(/^Age: ≥ 40/)).toBeVisible()
  await expect(counter(page)).not.toHaveText(women!)

  // Undo restores the selection from before that question.
  await page.getByRole('button', { name: 'Undo: same but older than 40' }).click()
  await expect(page.getByTestId('ask-turn')).toHaveCount(1)
  await expect(chips(page).getByText(/^Age:/)).toHaveCount(0)
  await expect(counter(page)).toHaveText(women!)

  // Start over clears the filters and the conversation.
  await page.getByRole('button', { name: 'Start over' }).click()
  await expect(page.getByTestId('ask-turn')).toHaveCount(0)
  await expect(counter(page)).toHaveText(TOTAL)
  await expect(page).not.toHaveURL(/sex=/)

  // The sidebar still works, and the next question builds on the manual change.
  await page.getByRole('group', { name: 'Sex' }).getByRole('checkbox', { name: /^Male/ }).check()
  await expect(counter(page)).not.toHaveText(TOTAL)
  await ask(page, 'from Germany', 1)
  await expect(chips(page).getByText('Sex: Male')).toBeVisible()
  await expect(chips(page).getByText(/Germany/)).toBeVisible()
  await expect(page).toHaveURL(/[?&]sex=male/)
})

test('unknown words are reported and the rest is applied', async ({ page }) => {
  await open(page)
  await startAsk(page)
  await ask(page, 'Women from Atlantis', 1)
  await expect(page.getByTestId('ask-turn')).toContainText(
    'Not understood: “Atlantis” is not a country in the data.',
  )
  await expect(chips(page).getByText('Sex: Female')).toBeVisible()
})

test('works with the keyboard alone and announces the confirmation', async ({ page }) => {
  await open(page)
  const toggle = page.getByRole('button', { name: 'Ask in plain English' })
  await toggle.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: 'Hide Ask' })).toHaveAttribute(
    'aria-expanded',
    'true',
  )
  // The panel is a lazy chunk: wait for it before moving on.
  await expect(page.getByTestId('ask-consent')).toBeVisible()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'Download model' })).toBeFocused()
  await page.keyboard.press('Enter')
  const input = page.getByRole('textbox', { name: 'Ask a question about the samples' })
  await expect(input).toBeFocused()
  await page.keyboard.type('only men')
  await page.keyboard.press('Enter')
  const live = page.getByTestId('ask-panel').getByRole('status')
  await expect(live).toHaveText('Set Sex to Male.')

  // An example chip is reachable after Start over.
  await page.getByRole('button', { name: 'Start over' }).focus()
  await page.keyboard.press('Enter')
  await expect(input).toBeFocused()
  await expect(live).toHaveText('Started over: all filters cleared.')
  await page.keyboard.press('Tab') // Ask (disabled: skipped) -> first example
  await expect(page.getByRole('button', { name: 'Women from Germany over 60' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(live).toContainText('Age to ≥ 60 (unknown excluded)')
})

test('an unsupported browser gets an explanation and the filters keep working', async ({
  page,
}) => {
  await open(page, 'fake-unsupported')
  await page.getByRole('button', { name: 'Ask in plain English' }).click()
  await expect(page.getByTestId('ask-unsupported')).toContainText('needs WebGPU')
  await page
    .getByRole('group', { name: 'Sex' })
    .getByRole('checkbox', { name: /^Female/ })
    .check()
  await expect(counter(page)).not.toHaveText(TOTAL)
})
