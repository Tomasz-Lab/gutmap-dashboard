// Dashboard state: filters, load status and the latest engine results (pure reducer).
import { isActiveFilter } from '../engine'
import type { FieldFilter, FilterState, Results } from '../engine'
import type { LoadProgress } from '../worker/loader'
import type { ColumnInfo, DatasetInfo } from '../worker/protocol'
import type { DataSource } from './dataSource'
import { sanitizeFilters } from './urlFilters'

export type LoadStatus = 'loading' | 'ready' | 'error'

export interface DashboardState {
  /** Data loading: `loading` until the first results arrive, `error` if loading failed. */
  status: LoadStatus
  /** Latest load progress (stage + bytes), `null` before the first report. */
  progress: LoadProgress | null
  /** Load error message (status `error`), else `null`. */
  error: string | null
  /** Error of the last filter evaluation (the previous results stay visible), else `null`. */
  evaluateError: string | null
  /** Manifest, row count, per-column dictionaries / extents and lookups, once loaded. */
  datasetInfo: DatasetInfo | null
  /** Current filters, AND across fields. Only fields with a filter are present. */
  filters: FilterState
  /** Results for `filters`, `null` until the first evaluation. */
  results: Results | null
  /** Where the data come from. */
  source: DataSource
}

export type DashboardAction =
  | { type: 'loadStarted' }
  | { type: 'progress'; progress: LoadProgress }
  | { type: 'loaded'; info: DatasetInfo }
  | { type: 'loadFailed'; message: string }
  | { type: 'results'; results: Results }
  | { type: 'evaluateFailed'; message: string }
  | { type: 'setFieldFilter'; field: string; filter: FieldFilter | null }
  | { type: 'resetFilters' }

export function initialState(source: DataSource, filters: FilterState = {}): DashboardState {
  return {
    status: 'loading',
    progress: null,
    error: null,
    evaluateError: null,
    datasetInfo: null,
    filters,
    results: null,
    source,
  }
}

export function dashboardReducer(state: DashboardState, action: DashboardAction): DashboardState {
  switch (action.type) {
    case 'loadStarted':
      return { ...state, status: 'loading', progress: null, error: null, results: null }
    case 'progress':
      return { ...state, progress: action.progress }
    case 'loaded':
      // Status stays `loading` until the first results arrive, so counters never show a
      // loaded dataset with no numbers. Filters that do not fit the data (e.g. from a shared
      // URL: unknown values, missing columns) are dropped before the first evaluation.
      return {
        ...state,
        datasetInfo: action.info,
        filters: sanitizeFilters(state.filters, columnsByName(action.info)),
      }
    case 'loadFailed':
      return { ...state, status: 'error', error: action.message }
    case 'results':
      return { ...state, status: 'ready', results: action.results, evaluateError: null }
    case 'evaluateFailed':
      if (state.status !== 'ready') return { ...state, status: 'error', error: action.message }
      return { ...state, evaluateError: action.message }
    case 'setFieldFilter': {
      const { [action.field]: _previous, ...rest } = state.filters
      const filters = action.filter ? { ...rest, [action.field]: action.filter } : rest
      return { ...state, filters }
    }
    case 'resetFilters':
      return Object.keys(state.filters).length === 0 ? state : { ...state, filters: {} }
  }
}

/** True when at least one filter narrows the selection (drives "Reset all"). */
export function hasActiveFilters(filters: FilterState): boolean {
  return Object.values(filters).some((f) => isActiveFilter(f))
}

/** Per-column info by name (`DatasetInfo.columns` is an array). */
export function columnsByName(info: DatasetInfo | null): Record<string, ColumnInfo> {
  const out: Record<string, ColumnInfo> = {}
  for (const c of info?.columns ?? []) out[c.name] = c
  return out
}
