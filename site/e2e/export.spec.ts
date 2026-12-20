import { readFile } from 'node:fs/promises'
import { expect, test, type Locator, type Page } from '@playwright/test'

// Runs on the synthetic dataset from `python -m pipeline build` (5,000 rows, no filters).
// The export bar has one Download button; every export goes through the modal (ADR 0014).
test.use({ viewport: { width: 1440, height: 900 } })

const today = () => {
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

const downloadButton = (page: Page) =>
  page.getByRole('region', { name: 'Export' }).getByRole('button', { name: /^Download / })
const modal = (page: Page) => page.getByRole('dialog', { name: 'Download selection' })
const manifest = (dialog: Locator, term: string) =>
  dialog.locator('dt', { hasText: term }).locator('xpath=following-sibling::dd[1]')

async function loaded(page: Page, url = './?view=explore') {
  await page.goto(url)
  await expect(downloadButton(page)).toBeEnabled()
}

async function openModal(page: Page) {
  await downloadButton(page).click()
  const dialog = modal(page)
  await expect(dialog).toBeVisible()
  return dialog
}

/** Clicks the modal's Download and reads the saved file; checks it against the manifest. */
async function download(page: Page, dialog: Locator) {
  const name = await dialog.getByTestId('export-file-name').textContent()
  const estimate = Number(await dialog.getByTestId('export-size').getAttribute('data-bytes'))
  await expect(dialog.getByTestId('export-preview')).not.toBeEmpty()
  const preview = (await dialog.getByTestId('export-preview').textContent()) ?? ''
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    dialog.getByRole('button', { name: /^Download gutmap_/ }).click(),
  ])
  const bytes = await readFile((await file.path())!)
  const text = bytes.toString('utf8')
  expect(file.suggestedFilename()).toBe(name)
  // The estimate is within ±25 % of the real file, and the preview is its first three lines.
  expect(Math.abs(estimate - bytes.length) / bytes.length).toBeLessThan(0.25)
  expect(text.split(/\r?\n/).slice(0, 3)).toEqual(preview.split('\n'))
  await expect(dialog).toBeHidden()
  // Every file ends with a line break: drop the empty last element.
  return { name: file.suggestedFilename(), lines: text.split(/\r?\n/).slice(0, -1) }
}

test('the bar has one Download button carrying the selection', async ({ page }) => {
  await loaded(page)
  const bar = page.getByRole('region', { name: 'Export' })
  await expect(bar.getByTestId('export-count')).toHaveText('5,000 samples selected')
  await expect(bar.getByText(/^\d+ studies · \d+ countries$/)).toBeVisible()
  await expect(bar.getByRole('button')).toHaveCount(1)
  await expect(downloadButton(page)).toHaveAccessibleName('Download 5,000 samples')
  // The page scrolls focused elements clear of the bar (WCAG 2.4.11): padding = bar height.
  const bar72 = await bar.evaluate((el) => [
    el.getBoundingClientRect().height,
    el.ownerDocument.defaultView!.getComputedStyle(el.ownerDocument.documentElement)
      .scrollPaddingBottom,
  ])
  expect(bar72).toEqual([72, '72px'])
})

test('exports exactly the selected samples through the modal', async ({ page }) => {
  await loaded(page)
  let dialog = await openModal(page)
  await expect(manifest(dialog, 'Samples (rows)')).toHaveText('5,000')

  await dialog.getByRole('radio', { name: /Sample IDs/ }).check()
  await dialog.getByRole('radio', { name: /^TXT/ }).check()
  const txt = await download(page, dialog)
  expect(txt.name).toBe(`gutmap_samples_5000_${today()}.txt`)
  expect(txt.lines).toHaveLength(5000)
  expect(new Set(txt.lines).size).toBe(5000)

  dialog = await openModal(page)
  await dialog.getByRole('radio', { name: /^CSV/ }).check()
  const csv = await download(page, dialog)
  expect(csv.name).toBe(`gutmap_samples_5000_${today()}.csv`)
  expect(csv.lines).toHaveLength(5001)
  expect(csv.lines[0]).toBe('run_accession')

  dialog = await openModal(page)
  await dialog.getByRole('radio', { name: /Metadata table/ }).check()
  await expect(dialog.getByRole('radio', { name: /^Table columns/ })).toBeChecked()
  const meta = await download(page, dialog)
  expect(meta.name).toBe(`gutmap_metadata_5000_${today()}.csv`)
  expect(meta.lines).toHaveLength(5001)
  expect(meta.lines[0]).toMatch(/^run_accession,study_accession,/)

  dialog = await openModal(page)
  await dialog.getByRole('radio', { name: /^All columns \(\d+\)/ }).check()
  await expect(manifest(dialog, 'Columns')).toHaveText('41')
  const all = await download(page, dialog)
  expect(all.lines[0]!.split(',')).toHaveLength(41)
})

test('the file matches a filtered, sorted selection', async ({ page }) => {
  await loaded(page)
  await page
    .getByRole('group', { name: 'Sex' })
    .getByRole('checkbox', { name: /^Female/ })
    .check()
  // Wait for the new results before reading the count (it shows 5,000 until they arrive).
  await expect(page.getByTestId('export-count').locator('strong')).not.toHaveText('5,000')
  const count = (await page.getByTestId('export-count').locator('strong').textContent())!
  const n = Number(count.replace(/,/g, ''))
  expect(n).toBeGreaterThan(0)
  expect(n).toBeLessThan(5000)
  await expect(downloadButton(page)).toHaveAccessibleName(`Download ${count} samples`)
  await page
    .getByRole('columnheader', { name: /Run accession/ })
    .getByRole('button')
    .click()
  await page
    .getByRole('columnheader', { name: /Run accession/ })
    .getByRole('button')
    .click()

  let dialog = await openModal(page)
  await dialog.getByRole('radio', { name: /Metadata table/ }).check()
  await dialog.getByRole('radio', { name: /^Table columns/ }).check()
  await expect(manifest(dialog, 'Row order')).toHaveText('Table sort: Run accession ↓')
  await expect(dialog.getByText(/^These samples come from \d+ stud/)).toBeVisible()
  const meta = await download(page, dialog)
  expect(meta.name).toBe(`gutmap_metadata_${n}_${today()}.csv`)
  expect(meta.lines).toHaveLength(n + 1)
  const header = meta.lines[0]!.split(',')
  const sex = header.indexOf('sex')
  expect(sex).toBeGreaterThan(-1)
  const rows = meta.lines.slice(1).map((l) => l.split(','))
  expect(rows.every((r) => r[sex] === 'female')).toBe(true)
  const ids = rows.map((r) => r[0]!)
  expect(ids).toEqual([...ids].sort().reverse())

  // Custom columns: the credit columns stay in, whatever is unticked.
  dialog = await openModal(page)
  await dialog.getByRole('radio', { name: 'Custom…' }).check()
  await expect(dialog.getByRole('checkbox', { name: /^PMID/ })).toBeDisabled()
  await dialog.getByRole('searchbox', { name: 'Search columns' }).fill('country')
  await dialog.getByRole('checkbox', { name: /^Country$/ }).uncheck()
  await dialog.getByRole('searchbox', { name: 'Search columns' }).fill('')
  const custom = await download(page, dialog)
  const customHeader = custom.lines[0]!.split(',')
  expect(customHeader.slice(0, 3)).toEqual(['run_accession', 'study_accession', 'dataset'])
  expect(customHeader).toContain('paper_pmid')
  expect(customHeader).not.toContain('country')

  // IDs of the same selection, as TXT.
  dialog = await openModal(page)
  await dialog.getByRole('radio', { name: /Sample IDs/ }).check()
  await dialog.getByRole('radio', { name: /^TXT/ }).check()
  const txt = await download(page, dialog)
  expect(txt.lines).toEqual(ids)
})

test('the data-files slot stays disabled with an explanation', async ({ page }) => {
  await loaded(page)
  const dialog = await openModal(page)
  const files = dialog.getByRole('radio', { name: /Data files/ })
  await expect(files).toBeDisabled()
  await expect(files).toHaveAccessibleDescription(/available once S3 file locations are added/i)
})

test('nothing to download at 0 samples', async ({ page }) => {
  await page.goto('./?view=explore&v=1&age=500-600')
  await expect(page.getByTestId('export-count')).toHaveText('0 samples selected')
  await expect(page.getByRole('button', { name: 'Nothing to download' })).toBeDisabled()
})

test.describe('keyboard only', () => {
  test('Download → Enter downloads, Esc closes, focus returns', async ({ page }) => {
    await loaded(page)
    const button = downloadButton(page)
    await button.focus()
    await page.keyboard.press('Enter')
    const dialog = modal(page)
    await expect(dialog).toBeVisible()
    // Focus starts on the checked Content radio and stays inside the dialog.
    await expect(dialog.getByRole('radio', { name: /Metadata table/ })).toBeFocused()
    for (let i = 0; i < 25; i++) {
      await page.keyboard.press('Tab')
      expect(await dialog.evaluate((d) => d.contains(d.ownerDocument.activeElement))).toBe(true)
    }
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expect(button).toBeFocused()

    // Arrow keys pick Sample IDs; Enter downloads; the choice is remembered.
    await page.keyboard.press('Enter')
    await expect(dialog).toBeVisible()
    await page.keyboard.press('ArrowUp')
    await expect(dialog.getByRole('radio', { name: /Sample IDs/ })).toBeChecked()
    const [first] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Enter')])
    expect(first.suggestedFilename()).toBe(`gutmap_samples_5000_${today()}.txt`)
    await expect(dialog).toBeHidden()
    await expect(button).toBeFocused()

    await page.keyboard.press('Enter')
    await expect(dialog.getByRole('radio', { name: /Sample IDs/ })).toBeChecked()
    const [again] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Enter')])
    expect(again.suggestedFilename()).toBe(first.suggestedFilename())
  })
})

test.describe('selection cue', () => {
  /** Records every value `data-cue` takes on the Download button. */
  async function recordCue(page: Page) {
    await downloadButton(page).evaluate((el) => {
      const win = el.ownerDocument.defaultView as unknown as {
        cueWrites: (string | null)[]
        MutationObserver: new (cb: () => void) => { observe(el: unknown, o: object): void }
      }
      win.cueWrites = []
      new win.MutationObserver(() => win.cueWrites.push(el.getAttribute('data-cue'))).observe(el, {
        attributeFilter: ['data-cue'],
      })
    })
    return () =>
      downloadButton(page).evaluate(
        (el) => (el.ownerDocument.defaultView as unknown as { cueWrites: string[] }).cueWrites,
      )
  }

  test('pulses once after a filter change, not at load', async ({ page }) => {
    await loaded(page)
    const writes = await recordCue(page)
    await page.waitForTimeout(800)
    expect(await writes()).toEqual([])
    await page.getByRole('group', { name: 'Sex' }).getByRole('checkbox', { name: /^Male/ }).check()
    await expect(downloadButton(page)).toHaveAttribute('data-cue', 'on')
    await expect(downloadButton(page)).not.toHaveAttribute('data-cue')
    expect((await writes()).filter((v) => v === 'on')).toHaveLength(1)
  })

  test.describe('under reduced motion', () => {
    test.use({ reducedMotion: 'reduce' })

    test('never sets data-cue', async ({ page }) => {
      await loaded(page)
      const writes = await recordCue(page)
      await page
        .getByRole('group', { name: 'Sex' })
        .getByRole('checkbox', { name: /^Male/ })
        .check()
      await expect(page.getByTestId('export-count').locator('strong')).not.toHaveText('5,000')
      const count = (await page.getByTestId('export-count').locator('strong').textContent())!
      // The settled change has happened once the announcer has read it out.
      await expect(page.getByTestId('selection-announcer')).toHaveText(
        `${count} of 5,000 samples selected`,
      )
      await page.waitForTimeout(300)
      expect(await writes()).toEqual([])
      await expect(downloadButton(page)).toHaveAccessibleName(`Download ${count} samples`)
    })
  })
})
