import { useCallback, useEffect, useMemo, useReducer, useState, type ReactNode } from 'react'
import type { EvaluateOptions, FieldFilter, FilterState } from '../engine'
import { createEngineClient, type EngineClient } from '../worker/client'
import { DashboardContext, type DashboardValue } from './context'
import { resolveDataSource, type DataSource } from './dataSource'
import { selectionQueries } from './queries'
import { columnsByName, dashboardReducer, hasActiveFilters, initialState } from './store'
import { decodeFilters } from './urlFilters'

export type CreateClient = (source: DataSource) => EngineClient

export interface DashboardProviderProps {
  /** Data location; defaults to `resolveDataSource()` (bundled data or `VITE_DATA_URL`). */
  source?: DataSource
  /** Engine client factory; tests pass a fake. Defaults to a real Web Worker client. */
  createClient?: CreateClient
  /** Histogram bins etc. for every evaluation; keep the object stable (memoise it). */
  evaluateOptions?: EvaluateOptions
  /**
   * Filters to start with. Default: the filters encoded in the page URL (`?v=1&…`, see
   * `urlFilters.ts`); pass `{}` to ignore the URL.
   */
  initialFilters?: FilterState
  children: ReactNode
}

const defaultCreateClient: CreateClient = (source) =>
  createEngineClient(source.baseUrl, { versioned: source.versioned })

function filtersFromLocation(): FilterState {
  return typeof window === 'undefined' ? {} : decodeFilters(window.location.search)
}

function message(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

/**
 * Owns one engine client (Web Worker): loads the data on mount, re-evaluates on every filter
 * change (stale results are dropped by the client) and exposes everything via `useDashboard()`.
 */
export function DashboardProvider({
  source: sourceProp,
  createClient = defaultCreateClient,
  evaluateOptions,
  initialFilters,
  children,
}: DashboardProviderProps) {
  // Fixed for the provider's lifetime: changing them would mean reloading everything.
  const [source] = useState(() => sourceProp ?? resolveDataSource())
  const [makeClient] = useState(() => createClient)
  const [state, dispatch] = useReducer(dashboardReducer, undefined, () =>
    initialState(source, initialFilters ?? filtersFromLocation()),
  )
  const [attempt, setAttempt] = useState(0)
  const [client, setClient] = useState<EngineClient | null>(null)

  // Load: one client per attempt; created in the effect so StrictMode's mount/unmount/mount
  // terminates the first one cleanly.
  useEffect(() => {
    let cancelled = false
    let engine: EngineClient | null = null
    dispatch({ type: 'loadStarted' })
    try {
      engine = makeClient(source)
    } catch (err) {
      dispatch({ type: 'loadFailed', message: message(err) })
      return
    }
    const loading = engine
    loading
      .load((progress) => {
        if (!cancelled) dispatch({ type: 'progress', progress })
      })
      .then((info) => {
        if (cancelled) return
        console.info(
          `gutMAP data ${info.manifest.data_version}: ${info.rowCount} rows loaded in ` +
            `${Math.round(info.loadMs)} ms`,
        )
        dispatch({ type: 'loaded', info })
        setClient(loading)
      })
      .catch((err: unknown) => {
        if (!cancelled) dispatch({ type: 'loadFailed', message: message(err) })
      })
    return () => {
      cancelled = true
      setClient(null)
      loading.terminate()
    }
  }, [source, makeClient, attempt])

  // Evaluate whenever the filters (or options) change once a client is loaded.
  useEffect(() => {
    if (!client) return
    let cancelled = false
    client
      .setFilters(state.filters, evaluateOptions)
      .then((results) => {
        if (!cancelled && results) dispatch({ type: 'results', results })
      })
      .catch((err: unknown) => {
        if (!cancelled) dispatch({ type: 'evaluateFailed', message: message(err) })
      })
    return () => {
      cancelled = true
    }
  }, [client, state.filters, evaluateOptions])

  const setFieldFilter = useCallback(
    (field: string, filter: FieldFilter | null) =>
      dispatch({ type: 'setFieldFilter', field, filter }),
    [],
  )
  const resetFilters = useCallback(() => dispatch({ type: 'resetFilters' }), [])
  const retry = useCallback(() => setAttempt((n) => n + 1), [])
  const queries = useMemo(() => selectionQueries(client), [client])

  const value = useMemo<DashboardValue>(() => {
    const info = state.datasetInfo
    return {
      ...state,
      ...queries,
      setFieldFilter,
      resetFilters,
      retry,
      hasActiveFilters: hasActiveFilters(state.filters),
      columns: columnsByName(info),
      lookups: info
        ? { countries: info.countries, health: info.health, columns: info.columnMeta }
        : null,
    }
  }, [state, queries, setFieldFilter, resetFilters, retry])

  return <DashboardContext.Provider value={value}>{children}</DashboardContext.Provider>
}
