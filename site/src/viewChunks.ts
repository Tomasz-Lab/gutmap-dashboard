// Loading of the two lazy view chunks (#106). Both views are lazy, so the entry chunk is only
// React, the view switch and `Root`: the landing does not download or evaluate the dashboard
// (and its module-level ECharts / map-geometry prefetches) before its first paint. The landing
// warms the dashboard chunk once the page is idle, next to the data preload
// (`prepareDashboard`), and `openDashboard()` waits for it before the View Transition.
//
// `lazy` suspends on its first render when its import is a promise, even an already settled
// one, which would (a) capture an empty frame inside the View Transition's `flushSync` and
// (b) on the first render commit the empty fallback, after which React holds the real content
// back for its ~300 ms Suspense reveal throttle. So the `lazy` imports below hand React a
// synchronous thenable once the chunk has loaded (React then renders the view at once), and
// `main.tsx` waits for `preloadInitialView()` before the first render.
import { currentView, setDashboardLoader } from './features/landing/route'

type LandingModule = typeof import('./features/landing/Landing')
type DashboardModule = typeof import('./App')

let landingChunk: Promise<LandingModule> | null = null
let dashboardChunk: Promise<DashboardModule> | null = null
let landingView: LandingModule['default'] | null = null
let dashboardView: DashboardModule['DashboardView'] | null = null

/** Loads the landing chunk once (a failed load is forgotten, so the next call retries). */
export function loadLanding(): Promise<LandingModule> {
  landingChunk ??= import('./features/landing/Landing').then(
    (m) => {
      landingView = m.default
      return m
    },
    (err: unknown) => {
      landingChunk = null
      throw err
    },
  )
  return landingChunk
}

/**
 * Loads the dashboard chunk once (shared by `lazy`, the landing's idle preload and the
 * switch); a failed load is forgotten, so the next call retries.
 */
export function loadDashboard(): Promise<DashboardModule> {
  dashboardChunk ??= import('./App').then(
    (m) => {
      dashboardView = m.DashboardView
      return m
    },
    (err: unknown) => {
      dashboardChunk = null
      throw err
    },
  )
  return dashboardChunk
}
setDashboardLoader(loadDashboard)

/**
 * A thenable that calls back synchronously with `value`; `lazy` only calls `then`, so it reads
 * the view at once. Typed as a `Promise` because React's `lazy` types ask for one.
 */
function settled<T>(value: T): Promise<T> {
  const thenable = { then: (onFulfilled: (v: T) => unknown) => onFulfilled(value) }
  return thenable as unknown as Promise<T>
}

/** `lazy` import of the landing: synchronous once the chunk has loaded. */
export function importLanding(): Promise<{ default: LandingModule['default'] }> {
  return landingView ? settled({ default: landingView }) : loadLanding()
}

/** `lazy` import of the dashboard view: synchronous once the chunk has loaded. */
export function importDashboard(): Promise<{ default: DashboardModule['DashboardView'] }> {
  return dashboardView
    ? settled({ default: dashboardView })
    : loadDashboard().then((m) => ({ default: m.DashboardView }))
}

/**
 * Loads the chunk of the view the URL asks for, before the first render. Never rejects: on a
 * failed load the view's `lazy` import tries again (and fails) as before.
 */
export function preloadInitialView(): Promise<void> {
  const load = currentView() === 'landing' ? loadLanding : loadDashboard
  return load().then(
    () => undefined,
    () => undefined,
  )
}
