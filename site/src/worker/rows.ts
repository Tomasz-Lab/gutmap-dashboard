// Row access for the sample table (#31) and file export (#32), run in the worker on the
// current selection. Pure functions over the column model; no DOM.
import type { Column, Dataset } from '../engine'

/** One table cell: `null` = unknown (categorical `unknown`, numeric NaN, empty text). */
export type CellValue = string | number | null

export interface RowsSort {
  column: string
  dir: 'asc' | 'desc'
}

/** `ids-txt`: one run accession per line, no header. `ids-csv`: `run_accession` column. */
export type ExportFormat = 'ids-txt' | 'ids-csv' | 'metadata-csv'

/** The sample key, written by the ID exports. */
export const ID_COLUMN = 'run_accession'

const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })

/** Per-row sort key and unknown flag for one column. */
interface SortKeys {
  key: Float64Array
  unknown: Uint8Array
}

function column(dataset: Dataset, name: string): Column {
  const col = dataset.byName[name]
  if (!col) throw new Error(`unknown column ${name}`)
  return col
}

function buildKeys(col: Column, rowCount: number): SortKeys {
  const key = new Float64Array(rowCount)
  const unknown = new Uint8Array(rowCount)
  if (col.kind === 'num') {
    for (let i = 0; i < rowCount; i++) {
      const v = col.values[i]!
      if (Number.isNaN(v)) unknown[i] = 1
      else key[i] = v
    }
  } else if (col.kind === 'cat') {
    // Rank the dictionary once, then each row's key is the rank of its code.
    const order = col.values.map((_, code) => code)
    order.sort((a, b) => collator.compare(col.values[a]!, col.values[b]!) || a - b)
    const rank = new Float64Array(col.values.length)
    order.forEach((code, r) => (rank[code] = r))
    for (let i = 0; i < rowCount; i++) {
      const code = col.codes[i]!
      if (code === col.unknownCode) unknown[i] = 1
      else key[i] = rank[code]!
    }
  } else {
    // Text: rank the distinct strings once (numeric-aware, so "99" < "100").
    const distinct = [...new Set(col.values)].filter((v) => v !== '')
    distinct.sort(collator.compare)
    const rank = new Map(distinct.map((v, r) => [v, r]))
    for (let i = 0; i < rowCount; i++) {
      const v = col.values[i]!
      if (v === '') unknown[i] = 1
      else key[i] = rank.get(v)!
    }
  }
  return { key, unknown }
}

/**
 * Sorting and slicing over a fixed dataset. Sort keys are built once per column; the sorted
 * order is cached for the latest (selection, column, direction).
 */
export function createRowSource(dataset: Dataset) {
  const keys = new Map<string, SortKeys>()
  let cache: { selection: Uint32Array; sortKey: string; order: Uint32Array } | null = null

  function keysFor(name: string): SortKeys {
    let k = keys.get(name)
    if (!k) {
      k = buildKeys(column(dataset, name), dataset.rowCount)
      keys.set(name, k)
    }
    return k
  }

  /**
   * Row indices of `selection` in display order: sorted by `sort` (stable, unknown last in
   * both directions), else in dataset order.
   */
  function order(selection: Uint32Array, sort?: RowsSort | null): Uint32Array {
    if (!sort) return selection
    const sortKey = `${sort.column}\u0000${sort.dir}`
    if (cache && cache.selection === selection && cache.sortKey === sortKey) return cache.order
    const { key, unknown } = keysFor(sort.column)
    const sign = sort.dir === 'desc' ? -1 : 1
    const sorted = selection.slice().sort((a, b) => {
      const ua = unknown[a]!
      const ub = unknown[b]!
      if (ua !== ub) return ua - ub
      if (!ua) {
        const d = key[a]! - key[b]!
        if (d !== 0) return sign * d
      }
      return a - b
    })
    cache = { selection, sortKey, order: sorted }
    return sorted
  }

  return {
    order,
    /** Cells of rows `offset … offset + limit` of `order(selection, sort)`. */
    rows(
      selection: Uint32Array,
      offset: number,
      limit: number,
      columns: string[],
      sort?: RowsSort | null,
    ): CellValue[][] {
      const cols = columns.map((name) => column(dataset, name))
      if (sort) column(dataset, sort.column)
      const ordered = order(selection, sort)
      const start = Math.max(0, Math.min(offset, ordered.length))
      const end = Math.max(start, Math.min(start + Math.max(0, limit), ordered.length))
      const out: CellValue[][] = []
      for (let r = start; r < end; r++) {
        const i = ordered[r]!
        out.push(cols.map((c) => cellValue(c, i)))
      }
      return out
    },
    /** The selection as file text (see `exportText`). */
    export(
      selection: Uint32Array,
      format: ExportFormat,
      columns?: string[],
      sort?: RowsSort | null,
    ): string {
      if (sort) column(dataset, sort.column)
      const rows = order(selection, sort)
      if (format !== 'metadata-csv') return exportText(dataset, rows, format, [ID_COLUMN])
      const names = columns && columns.length > 0 ? columns : dataset.columns.map((c) => c.name)
      return exportText(dataset, rows, format, names)
    },
  }
}

export type RowSource = ReturnType<typeof createRowSource>

/** Float32 storage turns 31.2 into 31.200000762939453; print the shortest float32 decimal. */
function numberValue(col: Extract<Column, { kind: 'num' }>, i: number): number | null {
  const v = col.values[i]!
  if (Number.isNaN(v)) return null
  return col.values instanceof Float32Array ? Number(v.toPrecision(7)) : v
}

export function cellValue(col: Column, i: number): CellValue {
  if (col.kind === 'num') return numberValue(col, i)
  if (col.kind === 'cat') {
    const code = col.codes[i]!
    return code === col.unknownCode ? null : col.values[code]!
  }
  const v = col.values[i]!
  return v === '' ? null : v
}

/** RFC 4180: quote fields containing a comma, quote, CR or LF; double inner quotes. */
export function csvField(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value
}

/** Text written for one cell: categorical unknown as `unknown`, numeric/text unknown empty. */
function exportValue(col: Column, i: number): string {
  if (col.kind === 'cat') return col.values[col.codes[i]!]!
  const v = cellValue(col, i)
  return v == null ? '' : String(v)
}

/**
 * File text for `rows` (row indices, in output order).
 * - `ids-txt`: one run accession per line, LF line ends, no header.
 * - `ids-csv`, `metadata-csv`: RFC 4180 CSV, CRLF line ends, header of column names.
 * Every file ends with a line break.
 */
export function exportText(
  dataset: Dataset,
  rows: Uint32Array,
  format: ExportFormat,
  columns: string[],
): string {
  const cols = columns.map((name) => column(dataset, name))
  if (format === 'ids-txt') {
    const ids = cols[0]!
    const lines: string[] = new Array(rows.length)
    for (let r = 0; r < rows.length; r++) lines[r] = exportValue(ids, rows[r]!)
    return rows.length === 0 ? '' : lines.join('\n') + '\n'
  }
  const lines: string[] = new Array(rows.length + 1)
  lines[0] = columns.map(csvField).join(',')
  for (let r = 0; r < rows.length; r++) {
    const i = rows[r]!
    let line = ''
    for (let c = 0; c < cols.length; c++) {
      if (c > 0) line += ','
      line += csvField(exportValue(cols[c]!, i))
    }
    lines[r + 1] = line
  }
  return lines.join('\r\n') + '\r\n'
}

/** UTF-8 byte length of `s` without encoding it (surrogate pairs count 4). */
export function utf8Length(s: string): number {
  let bytes = 0
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    if (c < 0x80) bytes += 1
    else if (c < 0x800) bytes += 2
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
      bytes += 4
      i++
    } else bytes += 3
  }
  return bytes
}

/** Rows measured per numeric / text column; categorical columns are always exact. */
export const MEAN_BYTES_SAMPLE = 8192

/**
 * Mean UTF-8 width of one field of `col` as `exportText` writes it to CSV (unknown as written,
 * RFC 4180 quoting included, no separator), over the whole dataset. Categorical columns weigh
 * each dictionary entry by its row count; numeric and text columns read at most
 * `MEAN_BYTES_SAMPLE` evenly spaced rows. Used for the export size estimate (ADR 0014).
 */
export function meanFieldBytes(col: Column, rowCount: number): number {
  if (rowCount === 0) return 0
  if (col.kind === 'cat') {
    const counts = new Float64Array(col.values.length)
    for (let i = 0; i < rowCount; i++) counts[col.codes[i]!]!++
    let total = 0
    col.values.forEach((v, code) => {
      if (counts[code]) total += counts[code]! * utf8Length(csvField(v))
    })
    return total / rowCount
  }
  const step = Math.max(1, rowCount / MEAN_BYTES_SAMPLE)
  let total = 0
  let n = 0
  for (let r = 0; r < rowCount; r += step) {
    total += utf8Length(csvField(exportValue(col, Math.floor(r))))
    n++
  }
  return total / n
}
