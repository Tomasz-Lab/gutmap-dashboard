import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DashboardProvider, type CreateClient } from '../../state'
import type { FilterState } from '../../engine'
import { inProcessClient, pendingClient } from '../../test/dashboardClient'
import { tableLoader } from '../table/tableFixture'
import { resetTableView, setSort } from '../table/tableView'
import { ExportBarContainer } from './ExportBarContainer'
import { exportFileName, isoDate } from './download'

const source = { baseUrl: '/data/', versioned: false }

interface Saved {
  name: string
  text: string
}

/** Captures files the bar saves (jsdom has no object URLs or downloads). */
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

function renderBar(createClient: CreateClient, initialFilters?: FilterState) {
  return render(
    <DashboardProvider source={source} createClient={createClient} initialFilters={initialFilters}>
      <ExportBarContainer />
    </DashboardProvider>,
  )
}

const ready = () => inProcessClient(tableLoader)
const today = isoDate(new Date())

beforeEach(() => {
  localStorage.clear()
  resetTableView()
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('exportFileName', () => {
  it('includes the kind, count and date', () => {
    const date = new Date(2026, 0, 5)
    expect(exportFileName('ids-txt', 12, date)).toBe('gutmap_samples_12_2026-01-05.txt')
    expect(exportFileName('ids-csv', 12, date)).toBe('gutmap_samples_12_2026-01-05.csv')
    expect(exportFileName('metadata-csv', 3, date)).toBe('gutmap_metadata_3_2026-01-05.csv')
  })
})

describe('ExportBarContainer', () => {
  it('disables the exports while loading and always disables the download command', () => {
    renderBar(pendingClient)
    for (const name of [/Sample IDs \(TXT\)/, /Sample IDs \(CSV\)/, /Metadata \(CSV\)/]) {
      expect(screen.getByRole('button', { name })).toBeDisabled()
    }
    const command = screen.getByRole('button', { name: 'Download command' })
    expect(command).toBeDisabled()
    expect(command).toHaveAccessibleDescription(/available once S3 file locations are added/i)
  })

  it('disables the exports when nothing is selected', async () => {
    renderBar(ready, { sex: { kind: 'set', values: ['nobody'] } })
    await waitFor(() => expect(screen.getByTestId('export-count')).toHaveTextContent('0 samples'))
    expect(screen.getByRole('button', { name: 'Sample IDs (TXT)' })).toBeDisabled()
  })

  it('downloads the sample IDs of the selection as TXT and CSV', async () => {
    const saved = captureDownloads()
    renderBar(ready, { sex: { kind: 'set', values: ['female'] } })
    const txt = screen.getByRole('button', { name: 'Sample IDs (TXT)' })
    await waitFor(() => expect(txt).toBeEnabled())
    fireEvent.click(txt)
    await waitFor(() => expect(saved).toHaveLength(1))
    expect(await saved[0]).toEqual({
      name: `gutmap_samples_2_${today}.txt`,
      text: 'SRRSYN1\nSRRSYN4\n',
    })

    fireEvent.click(screen.getByRole('button', { name: 'Sample IDs (CSV)' }))
    await waitFor(() => expect(saved).toHaveLength(2))
    expect(await saved[1]).toEqual({
      name: `gutmap_samples_2_${today}.csv`,
      text: 'run_accession\r\nSRRSYN1\r\nSRRSYN4\r\n',
    })
  })

  it('downloads metadata with the table columns in table order, or all columns', async () => {
    const saved = captureDownloads()
    renderBar(ready)
    const button = screen.getByRole('button', { name: 'Metadata (CSV)' })
    await waitFor(() => expect(button).toBeEnabled())
    act(() => setSort({ column: 'age_years', dir: 'desc' }))
    fireEvent.click(button)
    await waitFor(() => expect(saved).toHaveLength(1))
    const visible = await saved[0]!
    expect(visible.name).toBe(`gutmap_metadata_4_${today}.csv`)
    expect(visible.text.split('\r\n')).toEqual([
      'run_accession,study_accession,paper_pmid,sex,age_years',
      'SRRSYN4,unknown,99000002,female,70',
      'SRRSYN1,PRJSYN1,99000001,female,31.2',
      'SRRSYN3,PRJSYN2,,unknown,2',
      'SRRSYN2,PRJSYN1,99000001,male,',
      '',
    ])

    fireEvent.change(screen.getByRole('combobox', { name: 'Metadata columns' }), {
      target: { value: 'all' },
    })
    await waitFor(() => expect(button).toBeEnabled())
    fireEvent.click(button)
    await waitFor(() => expect(saved).toHaveLength(2))
    expect((await saved[1]!).text.split('\r\n')[0]).toBe(
      'run_accession,study_accession,paper_pmid,sex,age_years,subject_id',
    )
  })
})
