import { act, cleanup, render, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { inProcessClient } from '../test/dashboardClient'
import { DashboardProvider } from './DashboardProvider'
import type { DashboardValue } from './context'
import { useDashboard } from './useDashboard'
import { useUrlFilterSync } from './useUrlFilterSync'

afterEach(() => {
  cleanup()
  window.history.replaceState(null, '', '/')
})

const source = { baseUrl: '/data/', versioned: false }

function renderWithUrl(url: string) {
  window.history.replaceState(null, '', url)
  const latest: { current: DashboardValue | null } = { current: null }
  function Probe() {
    useUrlFilterSync(0)
    latest.current = useDashboard()
    return null
  }
  render(
    <DashboardProvider source={source} createClient={() => inProcessClient()}>
      <Probe />
    </DashboardProvider>,
  )
  return () => latest.current!
}

describe('filters in the URL', () => {
  it('starts from the URL filters and drops values that are not in the data', async () => {
    const dash = renderWithUrl('/app/?v=1&sex=female,alien&age=oops&keep=1#top')
    expect(dash().filters).toEqual({ sex: { kind: 'set', values: ['female', 'alien'] } })
    await waitFor(() => expect(dash().status).toBe('ready'))
    expect(dash().filters).toEqual({ sex: { kind: 'set', values: ['female'] } })
    expect(dash().results?.selectedCount).toBe(1)
    await waitFor(() => expect(window.location.search).toBe('?keep=1&v=1&sex=female'))
    expect(window.location.pathname).toBe('/app/')
    expect(window.location.hash).toBe('#top')
  })

  it('writes filter changes with replaceState and clears them on reset', async () => {
    const dash = renderWithUrl('/')
    await waitFor(() => expect(dash().status).toBe('ready'))
    const length = window.history.length
    act(() => dash().setFieldFilter('age_years', { kind: 'range', min: 10, includeUnknown: true }))
    await waitFor(() => expect(window.location.search).toBe('?v=1&age=10-~u'))
    expect(window.history.length).toBe(length)
    act(() => dash().resetFilters())
    await waitFor(() => expect(window.location.search).toBe(''))
  })

  it('restores the filters of the history entry on popstate', async () => {
    const dash = renderWithUrl('/?v=1&sex=male')
    await waitFor(() => expect(dash().status).toBe('ready'))
    window.history.replaceState(null, '', '/?v=1&country=SWE,XXX')
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    expect(dash().filters).toEqual({ country_iso3: { kind: 'set', values: ['SWE'] } })
  })

  it('ignores the URL when initial filters are given', () => {
    window.history.replaceState(null, '', '/?v=1&sex=male')
    const latest: { current: DashboardValue | null } = { current: null }
    function Probe() {
      latest.current = useDashboard()
      return null
    }
    render(
      <DashboardProvider source={source} createClient={() => inProcessClient()} initialFilters={{}}>
        <Probe />
      </DashboardProvider>,
    )
    expect(latest.current!.filters).toEqual({})
  })
})
