import { createContext } from 'react'
import type { FieldFilter } from '../engine'
import type { Country, HealthVocabulary, ColumnMeta } from '../worker/loader'
import type { ColumnInfo } from '../worker/protocol'
import type { SelectionQueries } from './queries'
import type { DashboardState } from './store'

/** Lookups shipped next to `samples.parquet` (docs/data/output-schema.md). */
export interface DashboardLookups {
  countries: Country[]
  health: HealthVocabulary
  /** `columns.json`, `null` when the build has none. */
  columns: ColumnMeta[] | null
}

/** What `useDashboard()` returns. */
export interface DashboardValue extends DashboardState, SelectionQueries {
  /** Set or clear (`null`) the filter of one field; other fields keep theirs. */
  setFieldFilter(field: string, filter: FieldFilter | null): void
  /** Clear every filter. */
  resetFilters(): void
  /** Load the data again with a fresh worker (after a load error). */
  retry(): void
  /** True when at least one filter narrows the selection. */
  hasActiveFilters: boolean
  /** `datasetInfo.columns` by name: categorical dictionaries (`values`), numeric `extent`. */
  columns: Record<string, ColumnInfo>
  /** Country, health and column lookups, `null` until the data are loaded. */
  lookups: DashboardLookups | null
}

export const DashboardContext = createContext<DashboardValue | null>(null)
