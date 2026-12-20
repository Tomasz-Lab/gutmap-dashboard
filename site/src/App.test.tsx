import { act, cleanup, render as rtlRender, screen, waitFor, within } from '@testing-library/react'
import type { ReactElement } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

// jsdom has no canvas: the map and plots get a no-op ECharts instance.
vi.mock('./components/charts/echarts', () => ({
  echarts: {
    init: () => ({ setOption() {}, on() {}, off() {}, resize() {}, dispose() {} }),
    registerMap() {},
  },
}))
import App from './App'
import { DashboardProvider, useDashboard, type CreateClient } from './state'
import { failingLoader, inProcessClient, pendingClient } from './test/dashboardClient'

const source = { baseUrl: '/data/', versioned: false }

/** Renders inside a provider whose data never finish loading, unless a client is given. */
function render(ui: ReactElement, createClient: CreateClient = pendingClient) {
  return rtlRender(
    <DashboardProvider source={source} createClient={createClient}>
      {ui}
    </DashboardProvider>,
  )
}

// Vitest runs without globals, so Testing Library does not clean up on its own.
afterEach(cleanup)

describe('App', () => {
  it('shows the title and the app version', () => {
    render(<App />)
    expect(screen.getByRole('heading', { level: 1, name: 'gutMAP dashboard' })).toBeInTheDocument()
    expect(screen.getByTestId('app-version')).toHaveTextContent(`v${__APP_VERSION__}`)
  })

  it('renders all landmark regions', () => {
    render(<App />)
    expect(screen.getByRole('banner')).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Project links' })).toBeInTheDocument()
    expect(screen.getByRole('complementary', { name: 'Filters' })).toBeInTheDocument()
    expect(screen.getByRole('main')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Summary' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Export' })).toBeInTheDocument()
    expect(screen.getByRole('contentinfo')).toBeInTheDocument()
  })

  it('links to the repository and the docs', () => {
    render(<App />)
    const nav = screen.getByRole('navigation', { name: 'Project links' })
    expect(within(nav).getByRole('link', { name: 'GitHub' })).toHaveAttribute(
      'href',
      'https://github.com/Tomasz-Lab/gutmap-dashboard',
    )
    expect(within(nav).getByRole('link', { name: 'Docs' })).toHaveAttribute(
      'href',
      expect.stringContaining('/docs'),
    )
  })

  it('renders every placeholder panel with a stable test id', () => {
    render(<App />)
    const ids = [
      'panel-map',
      'plots',
      'panel-plot-age',
      'panel-plot-bmi',
      'panel-plot-health',
      'panel-plot-sex',
      'panel-plot-depth',
      'panel-plot-antibiotics',
      'panel-plot-study',
      'panel-plot-completeness',
      'panel-table',
      'filter-panel',
      'export-bar',
    ]
    for (const id of ids) expect(screen.getByTestId(id)).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Samples by country' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Metadata completeness' })).toBeInTheDocument()
  })

  it('shows placeholders until data are loaded', () => {
    render(<App />)
    for (const id of ['samples', 'studies', 'countries']) {
      expect(screen.getByTestId(`counter-${id}`)).toHaveTextContent('\u2013')
    }
    expect(screen.getByTestId('filter-live-count')).toHaveTextContent('\u2013 of \u2013 samples')
    expect(screen.getByRole('button', { name: 'Reset all' })).toBeDisabled()
    expect(screen.getByTestId('export-count')).toHaveTextContent('0 samples selected')
    const exportBar = screen.getByRole('region', { name: 'Export' })
    for (const button of within(exportBar).getAllByRole('button')) expect(button).toBeDisabled()
  })

  it('keeps headings in order', () => {
    render(<App />)
    const levels = screen.getAllByRole('heading').map((h) => Number(h.tagName.slice(1)))
    expect(levels[0]).toBe(1)
    levels.forEach((level, i) => {
      if (i > 0) expect(level - levels[i - 1]!).toBeLessThanOrEqual(1)
    })
  })

  it('shows a loading state while the data load', () => {
    render(<App />)
    expect(screen.getByTestId('data-loading')).toHaveTextContent('Loading sample metadata')
    expect(screen.getByRole('progressbar', { name: 'Data loading progress' })).toBeInTheDocument()
  })
})

const liveCount = () => screen.getByTestId('filter-live-count')
const exportCount = () => screen.getByTestId('export-count')

describe('App with data', () => {
  it('shows the counters once the data are loaded', async () => {
    render(<App />, () => inProcessClient())
    await waitFor(() => expect(screen.getByTestId('counter-samples')).toHaveTextContent('Samples3'))
    expect(screen.getByTestId('counter-studies')).toHaveTextContent('Studies2')
    expect(screen.getByTestId('counter-countries')).toHaveTextContent('Countries2')
    expect(screen.getByTestId('filter-live-count')).toHaveTextContent('3 of 3 samples')
    expect(screen.getByTestId('export-count')).toHaveTextContent('3 samples selected')
    expect(screen.queryByTestId('data-loading')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reset all' })).toBeDisabled()
  })

  it('updates the counters with the selection and resets', async () => {
    let setFilter: ReturnType<typeof useDashboard>['setFieldFilter'] = () => {}
    function Grab() {
      setFilter = useDashboard().setFieldFilter
      return null
    }
    render(
      <>
        <App />
        <Grab />
      </>,
      () => inProcessClient(),
    )
    await waitFor(() => expect(liveCount()).toHaveTextContent('3 of 3 samples'))
    act(() => setFilter('sex', { kind: 'set', values: ['female'] }))
    await waitFor(() => expect(exportCount()).toHaveTextContent('1 sample selected'))
    expect(screen.getByTestId('filter-live-count')).toHaveTextContent('1 of 3 samples')
    expect(screen.getByTestId('counter-studies')).toHaveTextContent('Studies1')

    const reset = screen.getByRole('button', { name: 'Reset all' })
    expect(reset).toBeEnabled()
    act(() => reset.click())
    await waitFor(() => expect(exportCount()).toHaveTextContent('3 samples selected'))
  })

  it('shows the error and retries', async () => {
    let fail = true
    const createClient = vi.fn(() =>
      inProcessClient(fail ? failingLoader('could not reach /data/manifest.json') : undefined),
    )
    render(<App />, createClient)
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('The data could not be loaded')
    expect(alert).toHaveTextContent('could not reach /data/manifest.json')
    expect(screen.getByTestId('counter-samples')).toHaveTextContent('\u2013')

    fail = false
    act(() => within(alert).getByRole('button', { name: 'Retry' }).click())
    await waitFor(() => expect(liveCount()).toHaveTextContent('3 of 3 samples'))
    // The data alert specifically: jsdom cannot fetch the map shapes, so the map may show its own.
    expect(screen.queryByTestId('data-error')).not.toBeInTheDocument()
  })
})
