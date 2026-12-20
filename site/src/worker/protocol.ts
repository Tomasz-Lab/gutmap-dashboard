// Typed message protocol between the main thread and the data worker.
import type { ColumnKind, EvaluateOptions, FilterState, Results } from '../engine'
import type { ColumnMeta, Country, HealthVocabulary, LoadProgress, Manifest } from './loader'
import type { CellValue, ExportFormat, RowsSort } from './rows'
import type { StudyLookup } from './studies'

export type { StudyInfo, StudyLookup } from './studies'

/** What the UI needs to know about one column (no row data). */
export interface ColumnInfo {
  name: string
  kind: ColumnKind
  /** Categorical dictionary: position = code used in `Results.counts` / `facets` / `map`. */
  values?: string[]
  /** Numeric columns: min/max of the known values over the whole dataset (NaN if none). */
  extent?: { min: number; max: number }
  /**
   * Mean UTF-8 bytes of one exported CSV field of this column over the whole dataset (quoting
   * and unknowns as written, no separator); computed once at load for the export size estimate.
   */
  meanBytes?: number
}

export interface DatasetInfo {
  manifest: Manifest
  rowCount: number
  columns: ColumnInfo[]
  countries: Country[]
  health: HealthVocabulary
  columnMeta: ColumnMeta[] | null
  /** Study accession -> dataset name, PMID and publication year (#89). */
  studies: StudyLookup
  /** Download + parse time in milliseconds. */
  loadMs: number
}

export type WorkerRequest =
  /** `versioned`: `baseUrl` is a bucket prefix with `current.json` (see `ParquetLoaderOptions`). */
  | { type: 'load'; id: number; baseUrl: string; versioned?: boolean }
  | { type: 'setFilters'; id: number; filters: FilterState; options?: EvaluateOptions }
  /** Rows `offset … offset + limit` of the current selection, optionally sorted (#31). */
  | {
      type: 'getRows'
      id: number
      offset: number
      limit: number
      columns: string[]
      sort?: RowsSort | null
    }
  /** The current selection as a file (#32); `columns` apply to `metadata-csv` only. */
  | {
      type: 'exportSelection'
      id: number
      format: ExportFormat
      columns?: string[]
      sort?: RowsSort | null
    }

export type WorkerResponse =
  | { type: 'progress'; id: number; progress: LoadProgress }
  | { type: 'loaded'; id: number; info: DatasetInfo }
  | { type: 'results'; id: number; results: Results }
  /** `selectionId`: id of the `setFilters` request whose selection the rows come from. */
  | {
      type: 'rows'
      id: number
      selectionId: number
      offset: number
      total: number
      rows: CellValue[][]
    }
  /** UTF-8 bytes of the file (transferred); `rowCount` = data rows written (no header). */
  | {
      type: 'exported'
      id: number
      selectionId: number
      rowCount: number
      buffer: ArrayBuffer
    }
  | { type: 'error'; id: number; message: string }
