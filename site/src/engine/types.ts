// Column model, filter state and results of the in-browser filter engine (ADR 0004).
// Pure types: no React, no DOM. See docs/architecture.md.

/** The literal value used for missing categorical data (docs/data/output-schema.md). */
export const UNKNOWN = 'unknown'

/** Column kinds from the data contract (`columns.json` → `kind`). */
export type ColumnKind = 'id' | 'text' | 'cat' | 'num'

/** Dictionary-encoded categorical column. `values[unknownCode] === 'unknown'` always exists. */
export interface CategoricalColumn {
  kind: 'cat'
  name: string
  /** One code per row, index into `values`. */
  codes: Uint16Array
  /** Distinct values; position = code. */
  values: string[]
  /** Code of the `unknown` value. */
  unknownCode: number
}

/** Numeric column; `NaN` means unknown. int64 counts are stored as Float64. */
export interface NumericColumn {
  kind: 'num'
  name: string
  values: Float32Array | Float64Array
}

/** Free-text or identifier column; missing values are `''`. */
export interface TextColumn {
  kind: 'id' | 'text'
  name: string
  values: string[]
}

export type Column = CategoricalColumn | NumericColumn | TextColumn

/** A loaded table: every column has exactly `rowCount` entries. */
export interface Dataset {
  rowCount: number
  /** Columns in file order. */
  columns: Column[]
  /** Same columns by name. */
  byName: Record<string, Column>
}

/** OR within a field. An empty `values` list means "no filter". */
export interface SetFilter {
  kind: 'set'
  values: string[]
}

/**
 * Inclusive numeric range. A missing bound is open. Unknown (NaN) rows pass only when
 * `includeUnknown` is true. A range with no bounds and `includeUnknown: true` is no filter.
 */
export interface RangeFilter {
  kind: 'range'
  min?: number
  max?: number
  includeUnknown: boolean
}

export type FieldFilter = SetFilter | RangeFilter

/** Active filters by column name. Fields combine with AND. */
export type FilterState = Record<string, FieldFilter>

export interface HistogramSpec {
  /** `log` uses log10-spaced bins (for read_count / base_count). Default `linear`. */
  scale?: 'linear' | 'log'
  /** Number of bins (default 20). Ignored when `binWidth` is set on a linear scale. */
  bins?: number
  /** Linear only: fixed bin width aligned to multiples of it (e.g. 5-year age bins). */
  binWidth?: number
  /** Bin domain. Default: min/max of the known values in the whole dataset. */
  domain?: [number, number]
}

export interface EvaluateOptions {
  /** Histogram settings per numeric column. Unlisted numeric columns use defaults. */
  histograms?: Record<string, HistogramSpec>
  /** Column aggregated for the map. Default `country_iso3`. */
  mapField?: string
  /** Filters the map ignores. Default `country`, `country_iso3`, `continent`. */
  mapIgnores?: string[]
  /** Column counted for the "studies" summary. Default `study_accession`. */
  studyField?: string
}

export interface Histogram {
  scale: 'linear' | 'log'
  /** `bins + 1` bin edges; bin i is [edges[i], edges[i+1]), the last bin is closed. */
  edges: Float64Array
  /** Rows per bin; values outside the domain are clamped into the first/last bin. */
  counts: Uint32Array
  /** Rows with an unknown (NaN) value. */
  unknown: number
}

export interface Completeness {
  known: number
  unknown: number
}

/** Everything the UI needs after a filter change. Typed arrays are transferable. */
export interface Results {
  /** Total rows in the dataset. */
  total: number
  /** Rows passing every filter. */
  selectedCount: number
  /** Ascending row indices of the selection. */
  selection: Uint32Array
  /** Per categorical column: rows of the selection per code (for plots). */
  counts: Record<string, Uint32Array>
  /**
   * Per categorical column: rows per code under every filter except the column's own
   * (what each filter option would give). Equals `counts` for unfiltered columns.
   */
  facets: Record<string, Uint32Array>
  /** Per numeric column: histogram of the selection (for plots). */
  histograms: Record<string, Histogram>
  /** Per numeric column: histogram under every filter except the column's own. */
  rangeFacets: Record<string, Histogram>
  /** Per column (all kinds): known vs unknown values in the selection. */
  completeness: Record<string, Completeness>
  /** Rows per code of `mapField`, ignoring the `mapIgnores` filters. Empty if no such column. */
  map: Uint32Array
  /** Distinct known studies in the selection. */
  studyCount: number
  /** Distinct known countries (`mapField`) in the selection. */
  countryCount: number
  /** Time spent in evaluate, in milliseconds. */
  elapsedMs: number
}
