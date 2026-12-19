import { useEffect } from 'react'
import { useDashboard } from './useDashboard'
import { decodeFilters, replaceFilterParams, sanitizeFilters } from './urlFilters'

/** Delay before the URL follows a filter change (a dragged slider fires many changes). */
export const URL_SYNC_DELAY_MS = 300

/**
 * Keeps the page URL in step with the filters: every change is written with
 * `history.replaceState` (debounced, so the history is not flooded), and when the browser
 * moves to another history entry of this page (`popstate`) its filters are restored.
 * The initial filters are read from the URL by `DashboardProvider`. Mount once.
 */
export function useUrlFilterSync(delayMs = URL_SYNC_DELAY_MS): void {
  const { filters, datasetInfo, columns, resetFilters, setFieldFilter } = useDashboard()

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const { pathname, search, hash } = window.location
      const next = replaceFilterParams(search, filters)
      if (next !== search) {
        window.history.replaceState(window.history.state, '', `${pathname}${next}${hash}`)
      }
    }, delayMs)
    return () => window.clearTimeout(timer)
  }, [filters, delayMs])

  useEffect(() => {
    const onPopState = () => {
      const decoded = decodeFilters(window.location.search)
      const restored = datasetInfo ? sanitizeFilters(decoded, columns) : decoded
      resetFilters()
      for (const [field, filter] of Object.entries(restored)) setFieldFilter(field, filter)
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [datasetInfo, columns, resetFilters, setFieldFilter])
}
