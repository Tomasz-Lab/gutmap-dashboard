import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { EChartProps } from '../charts'

// Capture what the map hands to the (mocked) EChart wrapper.
const chart = vi.hoisted(() => ({ props: null as EChartProps | null, registerMap: vi.fn() }))

vi.mock('../charts', async () => {
  const { readChartTheme } = await import('../charts/theme')
  return {
    echarts: { registerMap: chart.registerMap },
    useChartTheme: () => readChartTheme(),
    EChart: (props: EChartProps) => {
      chart.props = props
      return <div role="img" aria-label={props.ariaLabel} data-testid={props.testId} />
    },
  }
})

const { WorldMap } = await import('./WorldMap')
const { resetWorldGeometryCache, WORLD_MAP_NAME } = await import('./geometry')

const square = (x: number, y: number, s: number) => [
  [
    [x, y],
    [x + s, y],
    [x + s, y + s],
    [x, y + s],
    [x, y],
  ],
]
const GEO = {
  type: 'FeatureCollection',
  features: [
    { iso3: 'BRA', name: 'Brazil', g: square(-60, -20, 20) },
    { iso3: 'USA', name: 'United States of America', g: square(-110, 30, 30) },
    { iso3: 'EGY', name: 'Egypt', g: square(25, 22, 10) },
  ].map((f) => ({
    type: 'Feature',
    properties: { iso3: f.iso3, name: f.name, cp: [0, 0] },
    geometry: { type: 'Polygon', coordinates: f.g },
  })),
}

const fetchMock = vi.fn()

beforeEach(() => {
  fetchMock.mockResolvedValue({ ok: true, json: () => Promise.resolve(GEO) })
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
  vi.useRealTimers()
  resetWorldGeometryCache()
  chart.props = null
})

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const series = () => (chart.props!.option as any).series[0]
const fakeInstance = (option: unknown) => ({ getOption: () => option }) as never

function renderMap(overrides: Partial<Parameters<typeof WorldMap>[0]> = {}) {
  const props = {
    counts: { USA: 900, BRA: 90, unknown: 10 },
    total: 1000,
    selected: ['EGY'],
    scale: 'log' as const,
    onScaleChange: vi.fn(),
    onToggleCountry: vi.fn(),
    ...overrides,
  }
  return { props, ...render(<WorldMap {...props} />) }
}

describe('WorldMap', () => {
  it('shows a loading state, then registers the geometry and draws the map', async () => {
    renderMap()
    expect(screen.getByRole('status')).toHaveTextContent('Loading map')
    expect(await screen.findByTestId('world-map-chart')).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith(`${import.meta.env.BASE_URL}geo/countries-110m.json`)
    expect(chart.registerMap).toHaveBeenCalledWith(WORLD_MAP_NAME, GEO)
    expect(screen.getByRole('img')).toHaveAccessibleName(/2 countries have samples/)

    const names = series().data.map((d: { name: string }) => d.name)
    expect(names).toEqual(['USA', 'BRA', 'EGY']) // `unknown` has no shape; EGY is selected
    expect(series().data[2].itemStyle.borderWidth).toBeGreaterThan(1)
  })

  it('accepts counts as a Map and uses caller-provided country names in the tooltip', async () => {
    renderMap({ counts: new Map([['BRA', 250]]), countryNames: { BRA: 'Brasil' } })
    await screen.findByTestId('world-map-chart')
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const formatter = (chart.props!.option as any).tooltip.formatter
    expect(formatter({ name: 'BRA', data: series().data[0] })).toContain('Brasil')
    expect(formatter({ name: 'BRA', data: series().data[0] })).toContain('250 samples · 25%')
    expect(formatter({ name: 'USA' })).toContain('United States of America')
  })

  it('lists countries with samples but no shape below the map', async () => {
    renderMap({ counts: { USA: 900, SGP: 12, MLT: 3 }, countryNames: { SGP: 'Singapore' } })
    expect(await screen.findByTestId('map-unmapped-note')).toHaveTextContent(
      'Too small to draw at this map scale: Singapore (12), MLT (3).',
    )
  })

  it('has no such note when every country has a shape', async () => {
    renderMap()
    await screen.findByTestId('world-map-chart')
    expect(screen.queryByTestId('map-unmapped-note')).toBeNull()
  })

  it('toggles a country on click', async () => {
    const { props } = renderMap()
    await screen.findByTestId('world-map-chart')
    act(() => chart.props!.onEvents!.click!({ name: 'BRA' }, fakeInstance({})))
    expect(props.onToggleCountry).toHaveBeenCalledWith('BRA')
  })

  it('switches between log and linear', async () => {
    const { props, rerender } = renderMap()
    await screen.findByTestId('world-map-chart')
    expect(screen.getByRole('button', { name: 'Log' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Linear' }))
    expect(props.onScaleChange).toHaveBeenCalledWith('linear')

    rerender(<WorldMap {...props} scale="linear" />)
    expect(series().data[0].value).toBe(900)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect((chart.props!.option as any).visualMap.max).toBe(900)
  })

  it('can leave the scale switch to the panel header', async () => {
    renderMap({ showScaleToggle: false })
    await screen.findByTestId('world-map-chart')
    expect(screen.queryByRole('group', { name: 'Colour scale' })).not.toBeInTheDocument()
  })

  it('keeps the zoomed view across data updates and resets it on request', async () => {
    const { props, rerender } = renderMap()
    await screen.findByTestId('world-map-chart')
    const reset = screen.getByRole('button', { name: 'Reset view' })
    expect(reset).toBeDisabled()

    vi.useFakeTimers()
    const roamed = fakeInstance({ series: [{ zoom: 3, center: [10, 50] }] })
    act(() => {
      chart.props!.onEvents!.georoam!({}, roamed)
      vi.advanceTimersByTime(250)
    })
    expect(series()).toMatchObject({ zoom: 3, center: [10, 50] })
    expect(reset).toBeEnabled()

    rerender(<WorldMap {...props} counts={{ USA: 1 }} />)
    expect(series()).toMatchObject({ zoom: 3, center: [10, 50] })

    fireEvent.click(reset)
    expect(series().zoom).toBe(1)
    expect(series().center).toBeUndefined()
    expect(reset).toBeDisabled()
  })

  it('shows an error with a retry when the geometry fails to load', async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 404 })
    renderMap()
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be loaded')
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByTestId('world-map-chart')).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})
