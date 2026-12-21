import { act, cleanup, configure, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { WorldMapProps } from '../../components/map/WorldMap'
import { DashboardProvider, useDashboard, type DashboardValue } from '../../state'
import { inProcessClient, pendingClient } from '../../test/dashboardClient'

// The real map needs canvas and geometry; a stub shows the props it gets.
let mapProps: WorldMapProps | null = null
vi.mock('../../components/map/WorldMap', () => ({
  WorldMap: (props: WorldMapProps) => {
    mapProps = props
    return <div data-testid="world-map-stub" />
  },
}))

const { MapPanel } = await import('./MapPanel')

// The first test awaits the lazy map chunk; under coverage instrumentation on a shared CI
// runner that can take longer than Testing Library's default 1 s.
configure({ asyncUtilTimeout: 5000 })

afterEach(() => {
  cleanup()
  mapProps = null
})

const source = { baseUrl: '/data/', versioned: false }

function renderPanel(createClient = () => inProcessClient()) {
  const dash: { current: DashboardValue | null } = { current: null }
  function Grab() {
    dash.current = useDashboard()
    return null
  }
  render(
    <DashboardProvider source={source} createClient={createClient}>
      <MapPanel />
      <Grab />
    </DashboardProvider>,
  )
  return () => dash.current!
}

describe('MapPanel', () => {
  it('shows a skeleton until results arrive', () => {
    renderPanel(pendingClient)
    expect(screen.getByTestId('chart-skeleton')).toBeInTheDocument()
    expect(screen.queryByTestId('world-map-stub')).not.toBeInTheDocument()
  })

  it('passes counts by ISO3, the map total and country names', async () => {
    renderPanel()
    await screen.findByTestId('world-map-stub')
    expect(mapProps!.counts).toEqual({ SWE: 1, USA: 1, unknown: 1 })
    expect(mapProps!.total).toBe(3)
    expect(mapProps!.selected).toEqual([])
    expect(mapProps!.addable).toBeNull()
    expect(screen.queryByTestId('map-selected-note')).toBeNull()
    expect(mapProps!.countryNames).toEqual({ SWE: 'Sweden', USA: 'United States' })
    expect(screen.getByTestId('map-unknown-note')).toHaveTextContent(
      '1 sample with unknown country is counted but not mapped.',
    )
    expect(screen.getByTestId('map-legend')).toHaveTextContent('Unknown country: 1')
  })

  it('offers the counts as a table for screen reader and keyboard users', async () => {
    renderPanel()
    await screen.findByTestId('world-map-stub')
    const details = screen.getByTestId('map-table')
    const toggle = screen.getByRole('button', { name: 'View as table' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(toggle).toHaveAttribute('aria-controls', details.id)
    expect(within(details).queryByRole('table')).toBeNull()
    act(() => toggle.click())
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    const table = await within(details).findByRole('table', { name: 'Samples by country' })
    const rows = within(table).getAllByRole('row').slice(1)
    expect(rows.map((r) => r.textContent)).toEqual([
      'Sweden133%',
      'United States133%',
      'Unknown133%',
    ])
  })

  it('lists the selected countries first and the others as addable in the table', async () => {
    const dash = renderPanel()
    await screen.findByTestId('world-map-stub')
    act(() => mapProps!.onToggleCountry('SWE'))
    await waitFor(() => expect(dash().results?.selectedCount).toBe(1))
    act(() => screen.getByRole('button', { name: 'View as table' }).click())
    const table = await screen.findByRole('table', { name: 'Samples by country' })
    const rows = within(table).getAllByRole('row').slice(1)
    expect(rows.map((r) => r.textContent)).toEqual([
      'Sweden (filtered)1100%',
      'Not selected · samples each would add',
      'United States1\u2013',
    ])
  })

  it('toggles the clicked country in the country_iso3 filter', async () => {
    const dash = renderPanel()
    await screen.findByTestId('world-map-stub')

    act(() => mapProps!.onToggleCountry('SWE'))
    expect(dash().filters.country_iso3).toEqual({ kind: 'set', values: ['SWE'] })
    await waitFor(() => expect(dash().results?.selectedCount).toBe(1))
    expect(mapProps!.selected).toEqual(['SWE'])
    // With a country filter only the selected countries are coloured (#159); the others are
    // offered with what they would add.
    expect(mapProps!.counts).toEqual({ SWE: 1 })
    expect(mapProps!.addable).toEqual({ USA: 1 })
    expect(mapProps!.total).toBe(1)
    expect(screen.getByTestId('map-selected-note')).toHaveTextContent(
      'Showing the selected countries; click another country to add it.',
    )
    expect(screen.getByTestId('map-legend')).toHaveTextContent('Unknown country: 0')
    expect(screen.queryByTestId('map-unknown-note')).toBeNull()

    act(() => mapProps!.onToggleCountry('USA'))
    expect(dash().filters.country_iso3).toEqual({ kind: 'set', values: ['SWE', 'USA'] })
    await waitFor(() => expect(mapProps!.counts).toEqual({ SWE: 1, USA: 1 }))
    expect(mapProps!.addable).toEqual({})

    act(() => mapProps!.onToggleCountry('SWE'))
    act(() => mapProps!.onToggleCountry('USA'))
    expect(dash().filters.country_iso3).toBeUndefined()
  })

  it('ignores countries that are not in the data', async () => {
    const dash = renderPanel()
    await screen.findByTestId('world-map-stub')
    act(() => mapProps!.onToggleCountry('FRA'))
    expect(dash().filters).toEqual({})
  })

  it('is Fig. 1, with the heading named by its title only', async () => {
    renderPanel()
    await screen.findByTestId('world-map-stub')
    expect(screen.getByText('Fig. 1')).toHaveAttribute('aria-hidden', 'true')
    expect(screen.getByRole('heading', { level: 2 })).toHaveAccessibleName('Samples by country')
    expect(screen.getByRole('region')).toHaveAccessibleName('Samples by country')
  })

  it('resets the zoomed view from the figure controls', async () => {
    renderPanel()
    await screen.findByTestId('world-map-stub')
    const reset = screen.getByRole('button', { name: 'Reset view' })
    expect(reset).toBeDisabled()
    act(() => mapProps!.onViewChange({ zoom: 3, center: [1, 2] }))
    expect(mapProps!.view).toEqual({ zoom: 3, center: [1, 2] })
    expect(reset).toBeEnabled()
    act(() => reset.click())
    expect(mapProps!.view).toEqual({ zoom: 1 })
    expect(reset).toBeDisabled()
  })

  it('switches between log and linear under the map', async () => {
    renderPanel()
    await screen.findByTestId('world-map-stub')
    expect(mapProps!.scale).toBe('log')
    const group = screen.getByRole('group', { name: 'Colour scale' })
    act(() => within(group).getByRole('button', { name: 'Linear' }).click())
    expect(mapProps!.scale).toBe('linear')
  })
})
