import {
  UNKNOWN,
  type CategoricalColumn,
  type Column,
  type ColumnKind,
  type Dataset,
  type NumericColumn,
  type TextColumn,
} from './types'

/** Max distinct values of a categorical column (codes are Uint16). */
export const MAX_CATEGORIES = 0xffff

/**
 * Column kinds from `docs/data/output-schema.md` (schema version 1). Used when `columns.json`
 * is missing. Keep in sync with the contract.
 */
export const CONTRACT_COLUMN_KINDS: Readonly<Record<string, ColumnKind>> = {
  run_accession: 'id',
  sample_accession: 'id',
  experiment_accession: 'id',
  study_accession: 'cat',
  dataset: 'cat',
  cohort: 'cat',
  paper_pmid: 'text',
  subject_id: 'text',
  timepoint: 'text',
  pub_year: 'num',
  country: 'cat',
  country_iso3: 'cat',
  continent: 'cat',
  sex: 'cat',
  age_years: 'num',
  age_raw: 'text',
  age_unit: 'cat',
  age_category: 'cat',
  bmi: 'num',
  antibiotics: 'cat',
  health_status_raw: 'text',
  health_label: 'cat',
  health_group: 'cat',
  disease_subtype: 'cat',
  diet: 'cat',
  smoker: 'cat',
  ever_smoker: 'cat',
  alcohol: 'cat',
  non_westernized: 'cat',
  lifestyle: 'cat',
  born_method: 'cat',
  feeding_practice: 'cat',
  premature: 'cat',
  gestational_age_weeks: 'num',
  body_site: 'cat',
  library_layout: 'cat',
  library_strategy: 'cat',
  instrument_platform: 'cat',
  instrument_model: 'cat',
  read_count: 'num',
  base_count: 'num',
}

/** Columns stored as Float64 (int64 counts that exceed float32 precision). */
export const FLOAT64_COLUMNS: ReadonlySet<string> = new Set(['read_count', 'base_count'])

type Raw = ArrayLike<unknown>

/**
 * Encode strings as a categorical column. `null`, `undefined` and `''` become `unknown`
 * (defensive: the contract already guarantees no nulls). `unknown` is always in `values`.
 */
export function categoricalColumn(name: string, raw: Raw): CategoricalColumn {
  const n = raw.length
  const codes = new Uint16Array(n)
  const values: string[] = [UNKNOWN]
  const index = new Map<string, number>([[UNKNOWN, 0]])
  for (let i = 0; i < n; i++) {
    const v = raw[i]
    const s = v === null || v === undefined || v === '' ? UNKNOWN : String(v)
    let code = index.get(s)
    if (code === undefined) {
      code = values.length
      if (code >= MAX_CATEGORIES) {
        throw new RangeError(`column ${name}: more than ${MAX_CATEGORIES} distinct values`)
      }
      values.push(s)
      index.set(s, code)
    }
    codes[i] = code
  }
  return { kind: 'cat', name, codes, values, unknownCode: 0 }
}

/** Numeric column; null/undefined/non-finite → NaN (unknown). Accepts bigint (int64). */
export function numericColumn(name: string, raw: Raw, float64 = false): NumericColumn {
  const n = raw.length
  const values = float64 ? new Float64Array(n) : new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const v = raw[i]
    const x = typeof v === 'number' ? v : typeof v === 'bigint' ? Number(v) : NaN
    values[i] = Number.isFinite(x) ? x : NaN
  }
  return { kind: 'num', name, values }
}

/** Text/id column; null/undefined → ''. */
export function textColumn(name: string, raw: Raw, kind: 'id' | 'text' = 'text'): TextColumn {
  const n = raw.length
  const values = new Array<string>(n)
  for (let i = 0; i < n; i++) {
    const v = raw[i]
    values[i] = v === null || v === undefined ? '' : String(v)
  }
  return { kind, name, values }
}

/** Build a column of the given kind from raw values. */
export function buildColumn(name: string, kind: ColumnKind, raw: Raw, float64 = false): Column {
  switch (kind) {
    case 'cat':
      return categoricalColumn(name, raw)
    case 'num':
      return numericColumn(name, raw, float64)
    case 'id':
    case 'text':
      return textColumn(name, raw, kind)
  }
}

function columnLength(c: Column): number {
  return c.kind === 'cat' ? c.codes.length : c.values.length
}

/** Assemble a dataset; all columns must have the same length and unique names. */
export function createDataset(columns: Column[]): Dataset {
  const rowCount = columns[0] ? columnLength(columns[0]) : 0
  const byName: Record<string, Column> = {}
  for (const c of columns) {
    if (columnLength(c) !== rowCount) {
      throw new Error(`column ${c.name} has ${columnLength(c)} rows, expected ${rowCount}`)
    }
    if (byName[c.name]) throw new Error(`duplicate column ${c.name}`)
    byName[c.name] = c
  }
  return { rowCount, columns, byName }
}
