import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { StrictMode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { EngineClient } from '../worker/client'
import { failingLoader, inProcessClient } from '../test/dashboardClient'
import { DashboardProvider } from './DashboardProvider'
import type { DashboardValue } from './context'
import { useDashboard } from './useDashboard'

afterEach(cleanup)

const source = { baseUrl: '/data/', versioned: false }

function renderProvider(createClient: () => EngineClient) {
  const latest: { current: DashboardValue | null } = { current: null }
  function Probe() {
    latest.current = useDashboard()
    return <span data-testid="status">{latest.current.status}</span>
  }
  render(
    <StrictMode>
      <DashboardProvider source={source} createClient={createClient}>
        <Probe />
      </DashboardProvider>
    </StrictMode>,
  )
  return () => latest.current!
}

describe('DashboardProvider', () => {
  it('loads the data and evaluates the empty filter state', async () => {
    const createClient = vi.fn(() => inProcessClient())
    const dash = renderProvider(createClient)
    expect(dash().status).toBe('loading')
    await waitFor(() => expect(dash().error ?? dash().status).toBe('ready'))
    const d = dash()
    expect(d.results?.selectedCount).toBe(3)
    expect(d.results?.studyCount).toBe(2)
    expect(d.results?.countryCount).toBe(2)
    expect(d.datasetInfo?.rowCount).toBe(3)
    expect(d.columns.sex?.values).toEqual(['unknown', 'female', 'male'])
    expect(d.lookups?.countries.map((c) => c.iso3)).toEqual(['SWE', 'USA'])
    expect(d.hasActiveFilters).toBe(false)
    expect(d.error).toBeNull()
  })

  it('re-evaluates on filter changes and resets', async () => {
    const dash = renderProvider(() => inProcessClient())
    await waitFor(() => expect(dash().status).toBe('ready'))

    act(() => dash().setFieldFilter('sex', { kind: 'set', values: ['female'] }))
    expect(dash().hasActiveFilters).toBe(true)
    await waitFor(() => expect(dash().results?.selectedCount).toBe(1))
    expect(dash().results?.studyCount).toBe(1)

    act(() => dash().resetFilters())
    await waitFor(() => expect(dash().results?.selectedCount).toBe(3))
    expect(dash().filters).toEqual({})
  })

  it('keeps the last results and reports evaluate errors', async () => {
    const dash = renderProvider(() => inProcessClient())
    await waitFor(() => expect(dash().status).toBe('ready'))
    act(() => dash().setFieldFilter('run_accession', { kind: 'set', values: ['x'] }))
    await waitFor(() => expect(dash().evaluateError).not.toBeNull())
    expect(dash().status).toBe('ready')
    expect(dash().results?.selectedCount).toBe(3)
  })

  it('shows load errors and retries with a fresh client', async () => {
    let fail = true
    const createClient = vi.fn(() =>
      fail ? inProcessClient(failingLoader('could not reach x (CORS)')) : inProcessClient(),
    )
    const dash = renderProvider(createClient)
    await waitFor(() => expect(dash().status).toBe('error'))
    expect(dash().error).toMatch(/CORS/)

    fail = false
    const before = createClient.mock.calls.length
    act(() => dash().retry())
    await waitFor(() => expect(dash().status).toBe('ready'))
    expect(createClient.mock.calls.length).toBeGreaterThan(before)
    expect(dash().error).toBeNull()
  })

  it('reports a client that cannot be created', async () => {
    const dash = renderProvider(() => {
      throw new Error('Worker is not defined')
    })
    await waitFor(() => expect(dash().status).toBe('error'))
    expect(screen.getByTestId('status')).toHaveTextContent('error')
  })

  it('terminates the client on unmount', async () => {
    const client = inProcessClient()
    const terminate = vi.spyOn(client, 'terminate')
    renderProvider(() => client)
    await waitFor(() => expect(terminate).toHaveBeenCalled()) // StrictMode remount
    cleanup()
    expect(terminate.mock.calls.length).toBeGreaterThanOrEqual(2)
  })
})

describe('useDashboard', () => {
  it('throws outside the provider', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    function Bare() {
      useDashboard()
      return null
    }
    expect(() => render(<Bare />)).toThrow(/DashboardProvider/)
    vi.restoreAllMocks()
  })
})
