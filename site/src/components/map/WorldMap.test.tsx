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
const { mapGeometry, resetWorldGeometryCache, WORLD_MAP_NAME } = await import('./geometry')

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
    { iso3: 'ATA', name: 'Antarctica', g: square(-180, -90, 30) },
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
/** Data items for countries (the frame lines come first and are named `_…`). */
const countries = () =>
  series().data.filter((d: { name: string }) => !d.name.startsWith('_')) as {
    name: string
    value: number
    itemStyle?: { borderWidth: number }
  }[]
const fakeInstance = (option: unknown) => ({ getOption: () => option }) as never

function renderMap(overrides: Partial<Parameters<typeof WorldMap>[0]> = {}) {
  const props = {
    counts: { USA: 900, BRA: 90, unknown: 10 },
    total: 1000,
    selected: ['EGY'],
    scale: 'log' as const,
    onToggleCountry: vi.fn(),
    view: { zoom: 1 },
    onViewChange: vi.fn(),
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
    // Antarctica is dropped (the map is cropped at 57°S); the frame lines come first.
    const registered = { ...GEO, features: GEO.features.filter((f) => f.properties.iso3 !== 'ATA') }
    expect(chart.registerMap).toHaveBeenCalledWith(WORLD_MAP_NAME, mapGeometry(registered as never))
    expect(screen.getByRole('img')).toHaveAccessibleName(/2 countries have samples/)

    const names = countries().map((d) => d.name)
    expect(names).toEqual(['USA', 'BRA', 'EGY']) // `unknown` has no shape; EGY is selected
    expect(countries()[2]!.itemStyle!.borderWidth).toBeGreaterThan(1)
  })

  it('accepts counts as a Map and uses caller-provided country names in the tooltip', async () => {
    renderMap({ counts: new Map([['BRA', 250]]), countryNames: { BRA: 'Brasil' } })
    await screen.findByTestId('world-map-chart')
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const formatter = (chart.props!.option as any).tooltip.formatter
    const html: string = formatter({ name: 'BRA', data: countries()[0] })
    expect(html).toContain('Brasil')
    expect(html.replace(/<[^>]+>/g, '')).toContain('250 samples · 25%')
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
    act(() => chart.props!.onEvents!.click!({ name: '_graticule' }, fakeInstance({})))
    expect(props.onToggleCountry).toHaveBeenCalledTimes(1)
  })

  it('lists Antarctica as not drawn instead of drawing it', async () => {
    renderMap({ counts: { ATA: 4, USA: 1 }, selected: [], countryNames: { ATA: 'Antarctica' } })
    expect(await screen.findByTestId('map-unmapped-note')).toHaveTextContent('Antarctica (4)')
    expect(countries().map((d) => d.name)).toEqual(['USA'])
  })

  it('uses the count, not its log, on the linear scale', async () => {
    const { props, rerender } = renderMap()
    await screen.findByTestId('world-map-chart')
    rerender(<WorldMap {...props} scale="linear" />)
    expect(countries()[0]!.value).toBe(900)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect((chart.props!.option as any).visualMap).toBeUndefined()
    expect(screen.getByRole('img')).toHaveAccessibleName(/linear colour scale/)
  })

  it('frames the map with lat/lon labels, hidden once the view has moved', async () => {
    const { props, rerender } = renderMap()
    await screen.findByTestId('world-map-chart')
    expect(screen.getByText('30°N')).toBeInTheDocument()
    expect(screen.getByText('150°W')).toBeInTheDocument()
    rerender(<WorldMap {...props} view={{ zoom: 2 }} />)
    expect(screen.queryByText('30°N')).toBeNull()
  })

  it('reports the settled view and draws the view it is given', async () => {
    const { props, rerender } = renderMap()
    await screen.findByTestId('world-map-chart')

    vi.useFakeTimers()
    const roamed = fakeInstance({ series: [{ zoom: 3, center: [10, 50] }] })
    act(() => {
      chart.props!.onEvents!.georoam!({}, roamed)
      vi.advanceTimersByTime(250)
    })
    expect(props.onViewChange).toHaveBeenCalledWith({ zoom: 3, center: [10, 50] })

    rerender(<WorldMap {...props} view={{ zoom: 3, center: [10, 50] }} counts={{ USA: 1 }} />)
    expect(series()).toMatchObject({ zoom: 3, center: [10, 50] })

    rerender(<WorldMap {...props} view={{ zoom: 1 }} />)
    expect(series().zoom).toBe(1)
    expect(series().center).toBeUndefined()
  })

  it('drops a roam that was still settling when the view is reset', async () => {
    const { props, rerender } = renderMap({ view: { zoom: 2 } })
    await screen.findByTestId('world-map-chart')
    vi.useFakeTimers()
    act(() => chart.props!.onEvents!.georoam!({}, fakeInstance({ series: [{ zoom: 4 }] })))
    rerender(<WorldMap {...props} view={{ zoom: 1 }} />)
    act(() => vi.advanceTimersByTime(250))
    expect(props.onViewChange).not.toHaveBeenCalled()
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
