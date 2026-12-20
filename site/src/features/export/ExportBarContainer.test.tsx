import { useEffect } from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { SelectionAnnouncer } from '../../components/layout'
import { DashboardProvider, useDashboard, type CreateClient } from '../../state'
import type { FilterState } from '../../engine'
import { inProcessClient, pendingClient } from '../../test/dashboardClient'
import { tableLoader } from '../table/tableFixture'
import { resetTableView, setSort, setVisibleColumns } from '../table/tableView'
import { CUE_MS, ExportBarContainer } from './ExportBarContainer'
import { exportFileName, isoDate } from './download'
import { DEFAULT_CHOICE, rememberChoice } from './exportConfig'

const source = { baseUrl: '/data/', versioned: false }

interface Saved {
  name: string
  text: string
}

/** Captures files the modal saves (jsdom has no object URLs or downloads). */
function captureDownloads() {
  const blobs = new Map<string, Blob>()
  const saved: Promise<Saved>[] = []
  vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
    const url = `blob:test/${blobs.size}`
    blobs.set(url, blob as Blob)
    return url
  })
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    saved.push(
      blobs
        .get(this.href)!
        .text()
        .then((text) => ({ name: this.download, text })),
    )
  })
  return saved
}

// jsdom has no `showModal` / `close`: the open attribute and the close event are enough here.
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    if (!this.open) return
    this.removeAttribute('open')
    this.dispatchEvent(new Event('close'))
  }
})

/** Lets a test change filters from outside the provider. */
const grab: { setFilter: ReturnType<typeof useDashboard>['setFieldFilter'] } = {
  setFilter: () => {},
}
function Announcer() {
  const { results, datasetInfo, setFieldFilter } = useDashboard()
  useEffect(() => {
    grab.setFilter = setFieldFilter
  }, [setFieldFilter])
  return (
    <SelectionAnnouncer
      selected={results?.selectedCount ?? null}
      total={datasetInfo?.rowCount ?? null}
      delayMs={50}
    />
  )
}

function renderBar(createClient: CreateClient, initialFilters?: FilterState) {
  return render(
    <DashboardProvider source={source} createClient={createClient} initialFilters={initialFilters}>
      <Announcer />
      <ExportBarContainer />
    </DashboardProvider>,
  )
}

const ready = () => inProcessClient(tableLoader)
const today = isoDate(new Date())
const downloadButton = () => screen.getByRole('button', { name: /^Download \d[\d,]* samples$/ })

async function openModal() {
  const button = await screen.findByRole('button', { name: /^Download \d[\d,]* samples$/ })
  await waitFor(() => expect(button).toBeEnabled())
  fireEvent.click(button)
  const dialog = await screen.findByRole('dialog', { name: 'Download selection' })
  await waitFor(() => expect(dialog).toHaveAttribute('open'))
  return dialog
}

const manifest = (dialog: HTMLElement, term: string) => {
  const dt = within(dialog).getByText(term, { selector: 'dt' })
  return dt.nextElementSibling!.textContent
}

beforeEach(() => {
  localStorage.clear()
  resetTableView()
  rememberChoice(DEFAULT_CHOICE)
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('exportFileName', () => {
  it('includes the kind, count and date', () => {
    const date = new Date(2026, 0, 5)
    expect(exportFileName('ids-txt', 12, date)).toBe('gutmap_samples_12_2026-01-05.txt')
    expect(exportFileName('ids-csv', 12, date)).toBe('gutmap_samples_12_2026-01-05.csv')
    expect(exportFileName('metadata-csv', 3, date)).toBe('gutmap_metadata_3_2026-01-05.csv')
  })
})

describe('Export bar', () => {
  it('has one Download button, disabled while loading', () => {
    renderBar(pendingClient)
    const bar = screen.getByRole('region', { name: 'Export' })
    const buttons = within(bar).getAllByRole('button')
    expect(buttons).toHaveLength(1)
    expect(buttons[0]).toBeDisabled()
    expect(buttons[0]).toHaveTextContent(/^Download/)
  })

  it('carries the count in its name, with studies and countries next to it', async () => {
    renderBar(ready)
    await screen.findByRole('button', { name: /^Download \d/ })
    expect(downloadButton()).toHaveAccessibleName('Download 4 samples')
    expect(downloadButton()).toHaveTextContent('Download 4')
    expect(screen.getByTestId('export-count')).toHaveTextContent('4 samples selected')
    expect(screen.getByText(/2 studies · \d+ countr/)).toBeInTheDocument()
  })

  it('reads "Nothing to download" and is disabled when nothing is selected', async () => {
    renderBar(ready, { age_years: { kind: 'range', min: 500, includeUnknown: false } })
    const button = await screen.findByRole('button', { name: 'Nothing to download' })
    expect(screen.getByTestId('export-count')).toHaveTextContent('0 samples selected')
    expect(button).toBeDisabled()
  })
})

describe('Selection cue', () => {
  function mockReducedMotion(reduce: boolean) {
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query: string) => ({ matches: reduce && query.includes('reduce') }) as MediaQueryList,
    )
  }

  beforeEach(() => {
    window.matchMedia ??= (() => ({ matches: false })) as unknown as typeof window.matchMedia
  })

  it('pulses once on a settled change, not at load', async () => {
    mockReducedMotion(false)
    renderBar(ready)
    await screen.findByRole('button', { name: /^Download \d/ })
    const button = downloadButton()
    await new Promise((r) => setTimeout(r, 120))
    expect(button).not.toHaveAttribute('data-cue')

    act(() => grab.setFilter('sex', { kind: 'set', values: ['female'] }))
    await waitFor(() => expect(button).toHaveAccessibleName('Download 2 samples'))
    await waitFor(() => expect(button).toHaveAttribute('data-cue', 'on'))
    await waitFor(() => expect(button).not.toHaveAttribute('data-cue'), {
      timeout: CUE_MS + 500,
    })
  })

  it('restarts the pulse on a new change during one', async () => {
    mockReducedMotion(false)
    renderBar(ready)
    const button = await screen.findByRole('button', { name: /^Download \d/ })
    act(() => grab.setFilter('sex', { kind: 'set', values: ['female'] }))
    await waitFor(() => expect(button).toHaveAttribute('data-cue', 'on'))
    // The value before each write: on → removed, removed → on (restart), on → removed (end).
    const before: (string | null)[] = []
    new MutationObserver((records) => records.forEach((r) => before.push(r.oldValue))).observe(
      button,
      { attributeFilter: ['data-cue'], attributeOldValue: true },
    )
    act(() => grab.setFilter('sex', { kind: 'set', values: ['male'] }))
    await waitFor(() => expect(before).toEqual(['on', null]))
    expect(button).toHaveAttribute('data-cue', 'on')
    await waitFor(() => expect(before).toEqual(['on', null, 'on']), { timeout: CUE_MS + 500 })
    expect(button).not.toHaveAttribute('data-cue')
  })

  it('never sets data-cue under reduced motion', async () => {
    mockReducedMotion(true)
    renderBar(ready)
    await screen.findByRole('button', { name: /^Download \d/ })
    const button = downloadButton()
    const writes: (string | null)[] = []
    new MutationObserver((records) =>
      records.forEach((r) => writes.push((r.target as Element).getAttribute('data-cue'))),
    ).observe(button, { attributeFilter: ['data-cue'] })
    act(() => grab.setFilter('sex', { kind: 'set', values: ['female'] }))
    await waitFor(() =>
      expect(screen.getByTestId('selection-announcer')).toHaveTextContent('2 of 4 samples'),
    )
    await new Promise((r) => setTimeout(r, 50))
    expect(writes).toEqual([])
  })
})

describe('Download modal', () => {
  it('is a labelled dialog with a disabled data-files slot (#35)', async () => {
    renderBar(ready)
    const dialog = await openModal()
    const files = within(dialog).getByRole('radio', { name: /Data files/ })
    expect(files).toBeDisabled()
    expect(files).toHaveAccessibleDescription(/available once S3 file locations are added/i)
    // Focus starts on the checked Content radio (metadata by default).
    expect(within(dialog).getByRole('radio', { name: /Metadata table/ })).toHaveFocus()
  })

  it('downloads sample IDs as TXT and CSV, and remembers the choice', async () => {
    const saved = captureDownloads()
    renderBar(ready, { sex: { kind: 'set', values: ['female'] } })
    let dialog = await openModal()
    fireEvent.click(within(dialog).getByRole('radio', { name: /Sample IDs/ }))
    fireEvent.click(within(dialog).getByRole('radio', { name: /TXT/ }))
    expect(manifest(dialog, 'File')).toBe(`gutmap_samples_2_${today}.txt`)
    expect(manifest(dialog, 'Columns')).toBe('1')
    await waitFor(() =>
      expect(within(dialog).getByTestId('export-preview')).toHaveTextContent('SRRSYN1 SRRSYN4'),
    )
    fireEvent.click(within(dialog).getByRole('button', { name: /^Download gutmap_samples/ }))
    await waitFor(() => expect(saved).toHaveLength(1))
    expect(await saved[0]).toEqual({
      name: `gutmap_samples_2_${today}.txt`,
      text: 'SRRSYN1\nSRRSYN4\n',
    })
    await waitFor(() => expect(dialog).not.toHaveAttribute('open'))
    expect(downloadButton()).toHaveFocus()

    // Reopen: the last choice is kept; Enter on the focused radio downloads again.
    dialog = await openModal()
    const txt = within(dialog).getByRole('radio', { name: /Sample IDs/ })
    expect(txt).toBeChecked()
    fireEvent.click(within(dialog).getByRole('radio', { name: /CSV/ }))
    fireEvent.keyDown(within(dialog).getByRole('radio', { name: /CSV/ }), { key: 'Enter' })
    await waitFor(() => expect(saved).toHaveLength(2))
    expect(await saved[1]).toEqual({
      name: `gutmap_samples_2_${today}.csv`,
      text: 'run_accession\r\nSRRSYN1\r\nSRRSYN4\r\n',
    })
  })

  it('downloads metadata with the table columns in table order and sort', async () => {
    const saved = captureDownloads()
    renderBar(ready)
    act(() => setSort({ column: 'age_years', dir: 'desc' }))
    const dialog = await openModal()
    expect(within(dialog).getByRole('radio', { name: 'Table columns (5)' })).toBeChecked()
    expect(manifest(dialog, 'Samples (rows)')).toBe('4')
    expect(manifest(dialog, 'Studies')).toBe('2')
    expect(manifest(dialog, 'Columns')).toBe('5')
    expect(manifest(dialog, 'Row order')).toBe('Table sort: Age ↓')
    expect(manifest(dialog, 'File')).toBe(`gutmap_metadata_4_${today}.csv`)
    expect(manifest(dialog, 'Size')).toMatch(/^≈ \d+ B$/)
    expect(within(dialog).getByText(/come from 2 studies/)).toBeInTheDocument()
    await waitFor(() =>
      expect(within(dialog).getByTestId('export-preview').textContent).toBe(
        [
          'run_accession,study_accession,paper_pmid,sex,age_years',
          'SRRSYN4,unknown,99000002,female,70',
          'SRRSYN1,PRJSYN1,99000001,female,31.2',
        ].join('\n'),
      ),
    )
    fireEvent.submit(dialog.querySelector('form')!)
    await waitFor(() => expect(saved).toHaveLength(1))
    const file = await saved[0]!
    expect(file.name).toBe(`gutmap_metadata_4_${today}.csv`)
    expect(file.text.split('\r\n')).toEqual([
      'run_accession,study_accession,paper_pmid,sex,age_years',
      'SRRSYN4,unknown,99000002,female,70',
      'SRRSYN1,PRJSYN1,99000001,female,31.2',
      'SRRSYN3,PRJSYN2,,unknown,2',
      'SRRSYN2,PRJSYN1,99000001,male,',
      '',
    ])
    // The estimate is shown with "≈" and lands near the real size.
    const estimate = Number(within(dialog).getByTestId('export-size').dataset.bytes)
    expect(Math.abs(estimate - new Blob([file.text]).size) / file.text.length).toBeLessThan(0.25)
  })

  it('writes all columns, and keeps the locked columns in a custom pick', async () => {
    const saved = captureDownloads()
    setVisibleColumns(['sex', 'age_years'])
    renderBar(ready)
    const dialog = await openModal()
    // The table hides the credit columns; they are written anyway.
    expect(within(dialog).getByRole('list', { name: 'Columns in the file' })).toHaveTextContent(
      'run_accessionstudy_accessionpaper_pmidsexage_years',
    )

    fireEvent.click(within(dialog).getByRole('radio', { name: 'All columns (6)' }))
    fireEvent.submit(dialog.querySelector('form')!)
    await waitFor(() => expect(saved).toHaveLength(1))
    expect((await saved[0]!).text.split('\r\n')[0]).toBe(
      'run_accession,study_accession,paper_pmid,sex,age_years,subject_id',
    )

    const again = await openModal()
    fireEvent.click(within(again).getByRole('radio', { name: 'Custom…' }))
    const locked = within(again).getByRole('checkbox', { name: /PMID/ })
    expect(locked).toBeChecked()
    expect(locked).toBeDisabled()
    fireEvent.click(within(again).getByRole('checkbox', { name: 'Sex' }))
    fireEvent.change(within(again).getByRole('searchbox', { name: 'Search columns' }), {
      target: { value: 'subj' },
    })
    expect(within(again).queryByRole('checkbox', { name: 'Age' })).not.toBeInTheDocument()
    fireEvent.click(within(again).getByRole('checkbox', { name: 'Subject ID' }))
    expect(manifest(again, 'Columns')).toBe('5')
    fireEvent.submit(again.querySelector('form')!)
    await waitFor(() => expect(saved).toHaveLength(2))
    expect((await saved[1]!).text.split('\r\n')[0]).toBe(
      'run_accession,study_accession,paper_pmid,age_years,subject_id',
    )
  })

  it('closes with Cancel and returns focus to the Download button', async () => {
    renderBar(ready)
    const dialog = await openModal()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(dialog).not.toHaveAttribute('open')
    expect(downloadButton()).toHaveFocus()
  })
})
