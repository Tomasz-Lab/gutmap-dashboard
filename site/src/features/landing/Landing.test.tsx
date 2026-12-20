import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import Landing from './Landing'
import type { Summary } from './summary'

afterEach(cleanup)

const SUMMARY: Summary = {
  schema_version: 1,
  data_version: 'synthetic-test',
  source: 'synthetic',
  samples: 5000,
  studies: 40,
  countries: 26,
  continents: 6,
  per_country: [
    { iso3: 'DEU', name: 'Germany', continent: 'Europe', samples: 1169, studies: 7 },
    {
      iso3: 'USA',
      name: 'United States of America',
      continent: 'North America',
      samples: 800,
      studies: 9,
    },
  ],
  unknown_country_samples: 2,
}

const source = { baseUrl: '/data/', versioned: false }

function fetchServing(summary: Summary | null) {
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url.endsWith('/data/manifest.json')) {
      return new Response(
        JSON.stringify({ data_version: 'x', files: summary ? { summary: 'summary.json' } : {} }),
      )
    }
    if (summary && url.endsWith('/data/summary.json')) return new Response(JSON.stringify(summary))
    return new Response('', { status: 404 })
  }) as unknown as typeof fetch
}

describe('Landing', () => {
  it('shows the wordmark and the headline numbers from summary.json', async () => {
    render(
      <Landing
        source={source}
        fetch={fetchServing(SUMMARY)}
        openDashboard={vi.fn()}
        preload={vi.fn()}
      />,
    )
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('gutMAP')
    expect(await screen.findByText('5,000')).toBeInTheDocument()
    expect(within(screen.getByTestId('headline-studies')).getByText('40')).toBeInTheDocument()
    expect(within(screen.getByTestId('headline-countries')).getByText('26')).toBeInTheDocument()
    expect(screen.getByText('Showing synthetic demo data.')).toBeInTheDocument()
  })

  it('hides the numbers when the build has no summary.json', async () => {
    const fetchFn = fetchServing(null)
    render(<Landing source={source} fetch={fetchFn} openDashboard={vi.fn()} preload={vi.fn()} />)
    await vi.waitFor(() => expect(fetchFn).toHaveBeenCalled())
    await vi.waitFor(() => expect(screen.queryByTestId('headline-samples')).toBeNull())
    expect(screen.getByRole('button', { name: 'Start exploring' })).toBeInTheDocument()
  })

  it('opens the dashboard from the CTA and from a country', async () => {
    const openDashboard = vi.fn()
    render(
      <Landing
        source={source}
        fetch={fetchServing(SUMMARY)}
        openDashboard={openDashboard}
        preload={vi.fn()}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Start exploring' }))
    expect(openDashboard).toHaveBeenLastCalledWith()

    fireEvent.click(await screen.findByRole('button', { name: /Germany/ }))
    expect(openDashboard).toHaveBeenLastCalledWith({
      country_iso3: { kind: 'set', values: ['DEU'] },
    })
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
