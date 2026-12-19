// Typed message protocol between the main thread and the data worker.
import type { ColumnKind, EvaluateOptions, FilterState, Results } from '../engine'
import type { ColumnMeta, Country, HealthVocabulary, LoadProgress, Manifest } from './loader'

/** What the UI needs to know about one column (no row data). */
export interface ColumnInfo {
  name: string
  kind: ColumnKind
  /** Categorical dictionary: position = code used in `Results.counts` / `facets` / `map`. */
  values?: string[]
  /** Numeric columns: min/max of the known values over the whole dataset (NaN if none). */
  extent?: { min: number; max: number }
}

export interface DatasetInfo {
  manifest: Manifest
  rowCount: number
  columns: ColumnInfo[]
  countries: Country[]
  health: HealthVocabulary
  columnMeta: ColumnMeta[] | null
  /** Download + parse time in milliseconds. */
  loadMs: number
}

export type WorkerRequest =
  /** `versioned`: `baseUrl` is a bucket prefix with `current.json` (see `ParquetLoaderOptions`). */
  | { type: 'load'; id: number; baseUrl: string; versioned?: boolean }
  | { type: 'setFilters'; id: number; filters: FilterState; options?: EvaluateOptions }

export type WorkerResponse =
  | { type: 'progress'; id: number; progress: LoadProgress }
  | { type: 'loaded'; id: number; info: DatasetInfo }
  | { type: 'results'; id: number; results: Results }
  | { type: 'error'; id: number; message: string }
