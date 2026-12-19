import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { DashboardProvider } from '../../state'
import { inProcessClient } from '../../test/dashboardClient'
import { FilterSidebar } from './FilterSidebar'

afterEach(() => {
  cleanup()
  window.history.replaceState(null, '', '/')
})

function renderSidebar() {
  render(
    <DashboardProvider
      source={{ baseUrl: '/data/', versioned: false }}
      createClient={() => inProcessClient()}
      initialFilters={{}}
    >
      <FilterSidebar />
    </DashboardProvider>,
  )
}

const counter = () => screen.getByTestId('filter-live-count')

describe('FilterSidebar', () => {
  it('shows the widgets of the loaded columns with facet counts', async () => {
    renderSidebar()
    await waitFor(() => expect(counter()).toHaveTextContent('3 of 3 samples'))
    const sex = screen.getByRole('group', { name: 'Sex' })
    expect(within(sex).getAllByRole('checkbox')).toHaveLength(3)
    expect(within(sex).getByRole('checkbox', { name: /Female/ })).toBeInTheDocument()
    expect(screen.getByRole('slider', { name: 'Age (years) minimum' })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Continent and country' })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Study (BioProject)' })).toBeInTheDocument()
    // Columns missing from the data (BMI, depth, health, antibiotics) are not shown.
    expect(screen.queryByRole('slider', { name: 'BMI minimum' })).toBeNull()
    expect(screen.queryByRole('group', { name: 'Antibiotics' })).toBeNull()
    expect(screen.queryByText('MAGs per sample')).toBeNull()
  })

  it('filters, shows chips, removes a chip and resets', async () => {
    renderSidebar()
    await waitFor(() => expect(counter()).toHaveTextContent('3 of 3 samples'))
    const sex = screen.getByRole('group', { name: 'Sex' })

    fireEvent.click(within(sex).getByRole('checkbox', { name: /Female/ }))
    await waitFor(() => expect(counter()).toHaveTextContent('1 of 3 samples'))
    const chip = screen.getByRole('button', { name: 'Remove filter Sex: Female' })

    fireEvent.click(within(sex).getByRole('checkbox', { name: /Male/ }))
    await waitFor(() => expect(counter()).toHaveTextContent('2 of 3 samples'))

    fireEvent.click(chip)
    await waitFor(() => expect(counter()).toHaveTextContent('1 of 3 samples'))
    expect(screen.queryByRole('button', { name: 'Remove filter Sex: Female' })).toBeNull()

    const ageMin = screen.getByRole('slider', { name: 'Age (years) minimum' })
    act(() => {
      fireEvent.keyDown(ageMin, { key: 'ArrowRight' })
    })
    expect(await screen.findByRole('button', { name: /Remove filter Age: ≥ 3/ })).toBeVisible()

    fireEvent.click(screen.getByRole('button', { name: 'Reset all' }))
    await waitFor(() => expect(counter()).toHaveTextContent('3 of 3 samples'))
    expect(screen.queryByTestId('active-filters')).toBeNull()
    expect(screen.getByRole('button', { name: 'Reset all' })).toBeDisabled()
  })

  it('labels countries by name and selects a whole continent', async () => {
    renderSidebar()
    await waitFor(() => expect(counter()).toHaveTextContent('3 of 3 samples'))
    const combo = screen.getByRole('combobox', { name: 'Continent and country' })
    fireEvent.focus(combo)
    fireEvent.click(combo)
    fireEvent.click(await screen.findByRole('option', { name: /Europe/ }))
    await waitFor(() => expect(counter()).toHaveTextContent('1 of 3 samples'))
    expect(screen.getByRole('button', { name: 'Remove filter Country: Sweden' })).toBeVisible()
  })
})
