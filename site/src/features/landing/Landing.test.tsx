import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import Landing from './Landing'
import type { LandingData, Summary } from './summary'
import { GEO, LANDING, SUMMARY } from './testData'

afterEach(cleanup)

const source = { baseUrl: '/data/', versioned: false }

function fetchServing(summary: Summary | null, landing: LandingData | null = null) {
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url.endsWith('/data/manifest.json')) {
      const files: Record<string, string> = {}
      if (summary) files.summary = 'summary.json'
      if (landing) files.landing = 'landing.json'
      return new Response(JSON.stringify({ data_version: 'x', files }))
    }
    if (summary && url.endsWith('/data/summary.json')) return new Response(JSON.stringify(summary))
    if (landing && url.endsWith('/data/landing.json')) return new Response(JSON.stringify(landing))
    if (url.endsWith('geo/countries-110m.json')) return new Response(JSON.stringify(GEO))
    return new Response('', { status: 404 })
  }) as unknown as typeof fetch
}

/** The number screen readers get (the moving number is aria-hidden). */
const finalValue = (testId: string) =>
  within(screen.getByTestId(testId)).getByText((_, el) => el?.className.includes('srOnly') ?? false)

describe('Landing', () => {
  it('shows the wordmark and the final numbers as plain text', async () => {
    render(
      <Landing
        source={source}
        fetch={fetchServing(SUMMARY, LANDING)}
        openDashboard={vi.fn()}
        preload={vi.fn()}
      />,
    )
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('gutMAP')
    expect(await screen.findByText('Germany')).toBeInTheDocument()
    expect(finalValue('headline-samples')).toHaveTextContent('6')
    expect(finalValue('headline-studies')).toHaveTextContent('2')
    expect(finalValue('headline-countries')).toHaveTextContent('2')
    expect(finalValue('headline-bases')).toHaveTextContent('3.0')
    expect(screen.getByText(/Demo data \(synthetic\)/)).toBeInTheDocument()
  })

  it('without canvas support or landing.json the visible counters show the final numbers', async () => {
    render(
      <Landing
        source={source}
        fetch={fetchServing(SUMMARY)}
        openDashboard={vi.fn()}
        preload={vi.fn()}
      />,
    )
    await screen.findByText('Germany')
    const samples = screen.getByTestId('headline-samples')
    await vi.waitFor(() =>
      expect(samples.querySelector('[aria-hidden="true"]')).toHaveTextContent('6'),
    )
    // no landing.json: no bases counter
    expect(screen.queryByTestId('headline-bases')).toBeNull()
  })

  it('starts the counters at their final values with reduced motion', async () => {
    render(
      <Landing
        source={source}
        fetch={fetchServing(SUMMARY, LANDING)}
        openDashboard={vi.fn()}
        preload={vi.fn()}
        reducedMotion
      />,
    )
    await screen.findByText('Germany')
    expect(
      screen.getByTestId('headline-samples').querySelector('[aria-hidden="true"]'),
    ).toHaveTextContent('6')
  })

  it('hides the numbers when the build has no summary.json', async () => {
    const fetchFn = fetchServing(null)
    render(<Landing source={source} fetch={fetchFn} openDashboard={vi.fn()} preload={vi.fn()} />)
    await vi.waitFor(() => expect(fetchFn).toHaveBeenCalled())
    await vi.waitFor(() => expect(screen.queryByTestId('headline-samples')).toBeNull())
    expect(screen.getByRole('button', { name: 'Start exploring' })).toBeInTheDocument()
  })

  it('opens the dashboard from the CTA and from the country index', async () => {
    const openDashboard = vi.fn()
    render(
      <Landing
        source={source}
        fetch={fetchServing(SUMMARY, LANDING)}
        openDashboard={openDashboard}
        preload={vi.fn()}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Start exploring' }))
    expect(openDashboard).toHaveBeenLastCalledWith()
    // One navigation per visit (#173): a second click does nothing.
    fireEvent.click(screen.getByRole('button', { name: 'Start exploring' }))
    expect(openDashboard).toHaveBeenCalledOnce()
    // Back to the landing allows the next one.
    window.dispatchEvent(new PopStateEvent('popstate'))

    const index = within(screen.getByTestId('hero-map'))
    fireEvent.click(await index.findByRole('button', { name: /Germany/ }))
    expect(openDashboard).toHaveBeenLastCalledWith({
      country_iso3: { kind: 'set', values: ['DEU'] },
    })
    expect(
      index.getByRole('button', { name: /United States of America.*2 samples · 1 study/ }),
    ).toBeInTheDocument()
    expect(screen.getByText(/1 sample has no known country/)).toBeInTheDocument()
  })

  it('starts the dashboard data preload in the background once idle', async () => {
    const preload = vi.fn()
    render(
      <Landing
        source={source}
        fetch={fetchServing(SUMMARY)}
        openDashboard={vi.fn()}
        preload={preload}
      />,
    )
    expect(preload).not.toHaveBeenCalled()
    await vi.waitFor(() => expect(preload).toHaveBeenCalledWith(source))
    expect(preload).toHaveBeenCalledOnce()
  })
})
