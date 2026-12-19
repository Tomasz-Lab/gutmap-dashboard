import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { ReactElement } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DashboardProvider } from '../../state'
import type { FilterState } from '../../engine'
import { inProcessClient, pendingClient } from '../../test/dashboardClient'
import { TablePanel } from './TablePanel'
import { tableLoader } from './tableFixture'
import { resetTableView, VISIBLE_COLUMNS_KEY } from './tableView'

const source = { baseUrl: '/data/', versioned: false }

function renderTable(ui: ReactElement, initialFilters?: FilterState) {
  return render(
    <DashboardProvider
      source={source}
      createClient={() => inProcessClient(tableLoader)}
      initialFilters={initialFilters}
    >
      {ui}
    </DashboardProvider>,
  )
}

function firstColumn() {
  return screen
    .getAllByTestId('table-row')
    .map((row) => within(row).getAllByRole('cell')[0]!.textContent)
}

beforeEach(() => {
  localStorage.clear()
  resetTableView()
})
afterEach(cleanup)

describe('TablePanel', () => {
  it('shows a placeholder while loading', () => {
    render(
      <DashboardProvider source={source} createClient={pendingClient}>
        <TablePanel />
      </DashboardProvider>,
    )
    expect(screen.getByText('Loading samples…')).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })

  it('lists the selection with the default columns, unknowns and source links', async () => {
    renderTable(<TablePanel />)
    await waitFor(() => expect(screen.getAllByTestId('table-row')).toHaveLength(4))
    const table = screen.getByRole('table', { name: 'Selected samples' })
    expect(table).toHaveAttribute('aria-rowcount', '5')
    const headers = screen.getAllByRole('columnheader').map((h) => h.textContent)
    expect(headers.join('|')).toMatch(
      /^Run accession.*\|Study \(BioProject\).*\|PMID.*\|Sex.*\|Age/,
    )
    expect(screen.queryByRole('columnheader', { name: /Subject ID/ })).not.toBeInTheDocument()

    const study = (await screen.findAllByRole('link', { name: 'PRJSYN1' }))[0]!
    expect(study).toHaveAttribute('href', 'https://www.ebi.ac.uk/ena/browser/view/PRJSYN1')
    expect(study).toHaveAttribute('rel', 'noopener noreferrer')
    expect(screen.getAllByRole('link', { name: '99000001' })[0]).toHaveAttribute(
      'href',
      'https://pubmed.ncbi.nlm.nih.gov/99000001/',
    )
    const second = within(screen.getAllByTestId('table-row')[1]!).getAllByRole('cell')
    expect(second[4]).toHaveTextContent('unknown')
    expect(screen.getByTestId('table-count')).toHaveTextContent('of 4 selected samples')
  })

  it('sorts by clicking a header: ascending, descending, off', async () => {
    renderTable(<TablePanel />)
    await waitFor(() => expect(firstColumn()).toEqual(['SRRSYN1', 'SRRSYN2', 'SRRSYN3', 'SRRSYN4']))
    const age = screen.getByRole('columnheader', { name: /Age/ })
    fireEvent.click(within(age).getByRole('button'))
    expect(age).toHaveAttribute('aria-sort', 'ascending')
    await waitFor(() => expect(firstColumn()).toEqual(['SRRSYN3', 'SRRSYN1', 'SRRSYN4', 'SRRSYN2']))
    fireEvent.click(within(age).getByRole('button'))
    expect(age).toHaveAttribute('aria-sort', 'descending')
    await waitFor(() => expect(firstColumn()).toEqual(['SRRSYN4', 'SRRSYN1', 'SRRSYN3', 'SRRSYN2']))
    fireEvent.click(within(age).getByRole('button'))
    expect(age).toHaveAttribute('aria-sort', 'none')
    await waitFor(() => expect(firstColumn()[0]).toBe('SRRSYN1'))
  })

  it('shows only the filtered selection', async () => {
    renderTable(<TablePanel />, { sex: { kind: 'set', values: ['female'] } })
    await waitFor(() => expect(firstColumn()).toEqual(['SRRSYN1', 'SRRSYN4']))
    expect(screen.getByTestId('table-count')).toHaveTextContent('of 2 selected samples')
  })

  it('picks columns and remembers the choice', async () => {
    renderTable(<TablePanel />)
    await waitFor(() => expect(screen.getAllByTestId('table-row')).toHaveLength(4))
    fireEvent.click(screen.getByRole('button', { name: 'Columns (5/6)' }))
    const picker = screen.getByRole('group', { name: 'Table columns' })
    fireEvent.click(within(picker).getByRole('checkbox', { name: 'Subject ID' }))
    fireEvent.click(within(picker).getByRole('checkbox', { name: 'Sex' }))
    expect(screen.getByRole('columnheader', { name: /Subject ID/ })).toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: /Sex/ })).not.toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem(VISIBLE_COLUMNS_KEY)!)).toEqual([
      'run_accession',
      'study_accession',
      'paper_pmid',
      'age_years',
      'subject_id',
    ])
    await waitFor(() => expect(screen.getByText('s1')).toBeInTheDocument())

    fireEvent.click(within(picker).getByRole('button', { name: 'Reset to default' }))
    expect(screen.getByRole('columnheader', { name: /Sex/ })).toBeInTheDocument()
    expect(localStorage.getItem(VISIBLE_COLUMNS_KEY)).toBeNull()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('group', { name: 'Table columns' })).not.toBeInTheDocument()
  })

  it('restores stored columns and ignores unknown names', async () => {
    localStorage.setItem(VISIBLE_COLUMNS_KEY, JSON.stringify(['subject_id', 'gone']))
    act(() => resetTableView())
    renderTable(<TablePanel />)
    await waitFor(() => expect(screen.getByText('s1')).toBeInTheDocument())
    expect(screen.getAllByRole('columnheader')).toHaveLength(1)
  })
})
