// Landing ↔ dashboard view switch without a router library (ADR 0010). Pure helpers plus a
// tiny `history` glue; the switch itself lives in `main.tsx`.
import { flushSync } from 'react-dom'
import type { FilterState } from '../../engine'
import { replaceFilterParams } from '../../state/urlFilters'

/** Query key and value that select the dashboard: `?view=explore`. */
export const VIEW_PARAM = 'view'
export const EXPLORE_VIEW = 'explore'

/** Query key of the filter URL format (`?v=1&…`, `urlFilters.ts`). */
const FILTER_VERSION_PARAM = 'v'

/** Fired on `window` after `openDashboard` pushed a new history entry. */
export const NAVIGATE_EVENT = 'gutmap:navigate'

export type View = 'landing' | 'explore'

function params(search: string): URLSearchParams {
  return new URLSearchParams(search.startsWith('?') ? search.slice(1) : search)
}

/**
 * The view a query string asks for: the dashboard for `view=explore` and for every shared
 * filter link (`v=…`, also links made before the landing existed); otherwise the landing.
 */
export function viewFromSearch(search: string): View {
  const p = params(search)
  return p.get(VIEW_PARAM) === EXPLORE_VIEW || p.has(FILTER_VERSION_PARAM) ? 'explore' : 'landing'
}

/**
 * `search` with `view=explore` first (added if missing, other parameters kept as written), so
 * the dashboard keeps its URL after all filters are cleared (the codec then drops `v=1`).
 */
export function withExploreView(search: string): string {
  const query = search.startsWith('?') ? search.slice(1) : search
  const rest = query
    .split('&')
    .filter((part) => part !== '' && part.split('=', 1)[0] !== VIEW_PARAM)
  return `?${[`${VIEW_PARAM}=${EXPLORE_VIEW}`, ...rest].join('&')}`
}

/** Dashboard URL (path + query) for `filters`, written with the shared filter codec. */
export function dashboardUrl(filters: FilterState = {}, pathname = window.location.pathname) {
  return `${pathname}${replaceFilterParams(`?${VIEW_PARAM}=${EXPLORE_VIEW}`, filters)}`
}

/** Filters that open the dashboard on one country (what a hero-map click does). */
export function countryFilters(iso3: string): FilterState {
  return { country_iso3: { kind: 'set', values: [iso3] } }
}

/** The part of `Document` used for the animated switch (missing in older browsers). */
interface ViewTransitionDocument {
  startViewTransition?: (update: () => void) => unknown
}

/** True when the user asked the OS for less motion. */
export function prefersReducedMotion(win: Pick<Window, 'matchMedia'> = window): boolean {
  return win.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
}

/**
 * Runs a DOM-changing `update` inside a View Transition (the browser's default cross-fade)
 * when the API exists and the user does not prefer reduced motion; otherwise runs it at once.
 * React renders inside `flushSync`, so the transition captures the new view, not a stale one.
 */
export function withViewTransition(
  update: () => void,
  doc: ViewTransitionDocument = document as ViewTransitionDocument,
  reducedMotion: () => boolean = prefersReducedMotion,
): void {
  if (typeof doc.startViewTransition !== 'function' || reducedMotion()) {
    update()
    return
  }
  doc.startViewTransition(() => flushSync(update))
}

/**
 * Opens the dashboard (optionally filtered) as a new history entry, so the browser's back
 * button returns to the landing. Used by the Start exploring button and the hero map.
 * The URL changes at once; the view switches inside a View Transition (`withViewTransition`).
 * Back/forward (`popstate`) switch without animation.
 */
export function openDashboard(filters: FilterState = {}): void {
  window.history.pushState(null, '', dashboardUrl(filters))
  withViewTransition(() => window.dispatchEvent(new Event(NAVIGATE_EVENT)))
}

/**
 * On start: a shared filter link without `view=explore` gets it (replaceState, no new entry),
 * so a reload after clearing every filter still shows the dashboard.
 */
export function normaliseInitialUrl(): void {
  const { pathname, search, hash } = window.location
  if (viewFromSearch(search) !== 'explore' || params(search).get(VIEW_PARAM) === EXPLORE_VIEW) {
    return
  }
  window.history.replaceState(
    window.history.state,
    '',
    `${pathname}${withExploreView(search)}${hash}`,
  )
}

/** Subscribes to URL changes that can switch the view (back/forward and `openDashboard`). */
export function subscribeToView(onChange: () => void): () => void {
  window.addEventListener('popstate', onChange)
  window.addEventListener(NAVIGATE_EVENT, onChange)
  return () => {
    window.removeEventListener('popstate', onChange)
    window.removeEventListener(NAVIGATE_EVENT, onChange)
  }
}

/** The current view, from `window.location`. */
export function currentView(): View {
  return viewFromSearch(window.location.search)
}
