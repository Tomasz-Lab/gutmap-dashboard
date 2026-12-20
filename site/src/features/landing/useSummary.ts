import { useEffect, useState } from 'react'
import type { DataSource } from '../../state/dataSource'
import { fetchSummary, type Summary } from './summary'

export type SummaryState =
  | { status: 'loading' }
  | { status: 'ready'; summary: Summary }
  /** The build has no `summary.json`, or it could not be read: the landing hides the numbers. */
  | { status: 'unavailable' }

/** Loads `summary.json` once for `source`. */
export function useSummary(source: DataSource, fetchFn?: typeof fetch): SummaryState {
  const [state, setState] = useState<SummaryState>({ status: 'loading' })
  useEffect(() => {
    let cancelled = false
    fetchSummary(source, fetchFn).then(
      (summary) => {
        if (!cancelled) setState(summary ? { status: 'ready', summary } : { status: 'unavailable' })
      },
      (err: unknown) => {
        console.warn('gutMAP landing: summary.json not available', err)
        if (!cancelled) setState({ status: 'unavailable' })
      },
    )
    return () => {
      cancelled = true
    }
  }, [source, fetchFn])
  return state
}
