import { describe, expect, it, vi } from 'vitest'
import { IDLE_TIMEOUT_MS, whenIdle } from './preload'

function fakeWindow(readyState: DocumentReadyState, idle: boolean) {
  const listeners = new Set<() => void>()
  const win = {
    document: { readyState },
    addEventListener: vi.fn((_: 'load', cb: () => void) => listeners.add(cb)),
    removeEventListener: vi.fn((_: 'load', cb: () => void) => listeners.delete(cb)),
    requestIdleCallback: idle ? vi.fn((_cb: () => void, _o?: { timeout: number }) => 7) : undefined,
    cancelIdleCallback: idle ? vi.fn() : undefined,
    setTimeout: vi.fn((_cb: () => void, _ms: number) => 9),
    clearTimeout: vi.fn(),
  }
  return { win, fireLoad: () => listeners.forEach((cb) => cb()) }
}

describe('whenIdle', () => {
  it('waits for the load event, then for an idle period', () => {
    const { win, fireLoad } = fakeWindow('loading', true)
    const task = vi.fn()
    whenIdle(task, win)
    expect(win.requestIdleCallback).not.toHaveBeenCalled()
    fireLoad()
    expect(win.requestIdleCallback).toHaveBeenCalledWith(task, { timeout: IDLE_TIMEOUT_MS })
    expect(task).not.toHaveBeenCalled()
  })

  it('schedules at once on a loaded page and falls back to setTimeout', () => {
    const { win } = fakeWindow('complete', false)
    const task = vi.fn()
    whenIdle(task, win)
    expect(win.setTimeout).toHaveBeenCalledWith(task, expect.any(Number))
  })

  it('cancels the pending idle callback or load listener', () => {
    const idle = fakeWindow('complete', true)
    whenIdle(vi.fn(), idle.win)()
    expect(idle.win.cancelIdleCallback).toHaveBeenCalledWith(7)

    const loading = fakeWindow('loading', true)
    whenIdle(vi.fn(), loading.win)()
    expect(loading.win.removeEventListener).toHaveBeenCalled()
    loading.fireLoad()
    expect(loading.win.requestIdleCallback).not.toHaveBeenCalled()
  })
})
