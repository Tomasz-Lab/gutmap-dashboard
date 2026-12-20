// Background preload of the dashboard data while the landing is shown (#105).
import { sharedClients } from '../../state/sharedClient'
import type { DataSource } from '../../state/dataSource'
import { prepareDashboard } from './route'

/** Longest wait for an idle period before the preload starts anyway. */
export const IDLE_TIMEOUT_MS = 2000

interface IdleWindow {
  document: { readyState: DocumentReadyState }
  addEventListener(type: 'load', listener: () => void, options?: { once: boolean }): void
  removeEventListener(type: 'load', listener: () => void): void
  requestIdleCallback?: (cb: () => void, options?: { timeout: number }) => number
  cancelIdleCallback?: (handle: number) => void
  setTimeout(cb: () => void, ms: number): number
  clearTimeout(handle: number): void
}

/**
 * Calls `task` once the page has loaded and the main thread is idle (`requestIdleCallback`,
 * or a short timeout where it is missing, e.g. Safari), so it never competes with the first
 * paint or the landing's entry animations. Returns a cancel function.
 */
export function whenIdle(task: () => void, win: IdleWindow = window as unknown as IdleWindow) {
  let cancelIdle: (() => void) | null = null
  const schedule = () => {
    if (win.requestIdleCallback) {
      const handle = win.requestIdleCallback(task, { timeout: IDLE_TIMEOUT_MS })
      cancelIdle = () => win.cancelIdleCallback?.(handle)
    } else {
      const handle = win.setTimeout(task, 200)
      cancelIdle = () => win.clearTimeout(handle)
    }
  }
  if (win.document.readyState === 'complete') {
    schedule()
    return () => cancelIdle?.()
  }
  win.addEventListener('load', schedule, { once: true })
  return () => {
    win.removeEventListener('load', schedule)
    cancelIdle?.()
  }
}

/**
 * Starts the dashboard's data load in the shared worker client and the download of the lazy
 * dashboard chunk (#106); both are no-ops when already done.
 */
export function preloadDashboardData(source: DataSource): void {
  sharedClients.preload(source)
  void prepareDashboard()
}
