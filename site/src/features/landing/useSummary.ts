import { useEffect, useState } from 'react'
import type { DataSource } from '../../state/dataSource'
import { fetchLandingContent, type LandingData, type Summary } from './summary'

export type SummaryState =
  | { status: 'loading' }
  | { status: 'ready'; summary: Summary; landing: LandingData | null }
  /** The build has no `summary.json`, or it could not be read: the landing hides the numbers. */
  | { status: 'unavailable'; landing: LandingData | null }

/** Loads `summary.json` and `landing.json` once for `source`. */
export function useSummary(source: DataSource, fetchFn?: typeof fetch): SummaryState {
  const [state, setState] = useState<SummaryState>({ status: 'loading' })
  useEffect(() => {
    let cancelled = false
    fetchLandingContent(source, fetchFn).then(
      ({ summary, landing }) => {
        if (cancelled) return
        setState(
          summary ? { status: 'ready', summary, landing } : { status: 'unavailable', landing },
        )
      },
      (err: unknown) => {
        console.warn('gutMAP landing: summary.json not available', err)
        if (!cancelled) setState({ status: 'unavailable', landing: null })
      },
    )
    return () => {
      cancelled = true
    }
  }, [source, fetchFn])
  return state
}
