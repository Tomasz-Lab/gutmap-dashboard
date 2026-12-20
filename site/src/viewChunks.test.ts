import { afterEach, describe, expect, it, vi } from 'vitest'

// The view chunks are mocked: `App` fails on the first import and loads on the second.
let appAttempts = 0
vi.mock('./App', () => {
  appAttempts += 1
  if (appAttempts === 1) throw new Error('chunk 404')
  return { DashboardView: () => null }
})
vi.mock('./features/landing/Landing', () => ({ default: () => null }))

afterEach(() => {
  window.history.replaceState(null, '', '/')
})

describe('viewChunks (#106)', () => {
  it('forgets a failed dashboard load, so the next call retries', async () => {
    const { loadDashboard, importDashboard } = await import('./viewChunks')
    await expect(loadDashboard()).rejects.toThrow()
    const m = await loadDashboard()
    expect(typeof m.DashboardView).toBe('function')
    // once loaded, the lazy import settles synchronously
    let view: unknown = null
    void importDashboard().then((x) => (view = x.default))
    expect(view).toBe(m.DashboardView)
  })

  it('preloadInitialView loads the landing chunk on the landing and never rejects', async () => {
    const { importLanding, preloadInitialView } = await import('./viewChunks')
    await expect(preloadInitialView()).resolves.toBeUndefined()
    let view: unknown = null
    void importLanding().then((x) => (view = x.default))
    expect(typeof view).toBe('function')
  })
})
