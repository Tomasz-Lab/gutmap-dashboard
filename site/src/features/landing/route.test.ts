import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  countryFilters,
  currentView,
  dashboardUrl,
  NAVIGATE_EVENT,
  normaliseInitialUrl,
  openDashboard,
  prefersReducedMotion,
  subscribeToView,
  viewFromSearch,
  withExploreView,
  withViewTransition,
} from './route'

afterEach(() => {
  window.history.replaceState(null, '', '/')
})

describe('viewFromSearch', () => {
  it.each([
    ['', 'landing'],
    ['?', 'landing'],
    ['?foo=bar', 'landing'],
    ['?view=other', 'landing'],
    ['?view=explore', 'explore'],
    ['?foo=bar&view=explore&v=1&sex=female', 'explore'],
    // Shared filter links made before the landing existed open the dashboard directly.
    ['?v=1&sex=female', 'explore'],
    ['?v=2&sex=female', 'explore'],
  ])('%s → %s', (search, view) => {
    expect(viewFromSearch(search)).toBe(view)
  })
})

describe('withExploreView', () => {
  it('puts view=explore first and keeps the rest as written', () => {
    expect(withExploreView('')).toBe('?view=explore')
    expect(withExploreView('?v=1&sex=female')).toBe('?view=explore&v=1&sex=female')
    expect(withExploreView('?foo=a%2Cb&view=x&v=1')).toBe('?view=explore&foo=a%2Cb&v=1')
  })
})

describe('dashboardUrl', () => {
  it('builds the dashboard URL with the filter codec', () => {
    expect(dashboardUrl({}, '/gutmap-dashboard/')).toBe('/gutmap-dashboard/?view=explore')
    expect(dashboardUrl(countryFilters('DEU'), '/gutmap-dashboard/')).toBe(
      '/gutmap-dashboard/?view=explore&v=1&country=DEU',
    )
    expect(
      dashboardUrl(
        {
          sex: { kind: 'set', values: ['female'] },
          age_years: { kind: 'range', min: 20, max: 60, includeUnknown: true },
        },
        '/',
      ),
    ).toBe('/?view=explore&v=1&age=20-60~u&sex=female')
  })
})

describe('history glue', () => {
  it('openDashboard pushes an entry and notifies subscribers', () => {
    const onChange = vi.fn()
    const unsubscribe = subscribeToView(onChange)
    const length = window.history.length
    expect(currentView()).toBe('landing')

    openDashboard(countryFilters('SWE'))

    expect(window.history.length).toBe(length + 1)
    expect(window.location.search).toBe('?view=explore&v=1&country=SWE')
    expect(currentView()).toBe('explore')
    expect(onChange).toHaveBeenCalledTimes(1)

    unsubscribe()
    window.dispatchEvent(new Event(NAVIGATE_EVENT))
    window.dispatchEvent(new PopStateEvent('popstate'))
    expect(onChange).toHaveBeenCalledTimes(1)
  })

  it('normaliseInitialUrl adds view=explore to shared filter links without a new entry', () => {
    window.history.replaceState(null, '', '/?v=1&sex=female#top')
    const length = window.history.length
    normaliseInitialUrl()
    expect(window.location.search).toBe('?view=explore&v=1&sex=female')
    expect(window.location.hash).toBe('#top')
    expect(window.history.length).toBe(length)
  })

  it('normaliseInitialUrl leaves the landing and dashboard URLs alone', () => {
    window.history.replaceState(null, '', '/?foo=bar')
    normaliseInitialUrl()
    expect(window.location.search).toBe('?foo=bar')
    window.history.replaceState(null, '', '/?v=1&view=explore')
    normaliseInitialUrl()
    expect(window.location.search).toBe('?v=1&view=explore')
  })
})

describe('withViewTransition', () => {
  it('runs the update at once when the API is missing', () => {
    const update = vi.fn()
    withViewTransition(update, {}, () => false)
    expect(update).toHaveBeenCalledOnce()
  })

  it('runs the update inside startViewTransition when available', () => {
    const update = vi.fn()
    const startViewTransition = vi.fn((cb: () => void) => cb())
    withViewTransition(update, { startViewTransition }, () => false)
    expect(startViewTransition).toHaveBeenCalledOnce()
    expect(update).toHaveBeenCalledOnce()
  })

  it('skips the animation when the user prefers reduced motion', () => {
    const update = vi.fn()
    const startViewTransition = vi.fn()
    withViewTransition(update, { startViewTransition }, () => true)
    expect(startViewTransition).not.toHaveBeenCalled()
    expect(update).toHaveBeenCalledOnce()
  })
})

describe('prefersReducedMotion', () => {
  it('reads the media query and tolerates a missing matchMedia', () => {
    const matchMedia = vi.fn((query: string) => ({ matches: query.includes('reduce') }))
    expect(prefersReducedMotion({ matchMedia } as unknown as Window)).toBe(true)
    expect(prefersReducedMotion({} as Window)).toBe(false)
  })
})
