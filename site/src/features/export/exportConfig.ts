// What the download modal will save (ADR 0014, section 7): the user's choice, the columns it
// resolves to, the file's row order, size estimate and preview lines. Pure functions, no DOM.
import {
  csvField,
  ID_COLUMN,
  type CellValue,
  type ExportFormat,
  type RowsSort,
} from '../../worker/rows'
import type { ColumnDef } from '../table/tableView'

export type ExportContent = 'ids' | 'metadata'
export type IdsFormat = 'txt' | 'csv'
export type ColumnPreset = 'table' | 'all' | 'custom'

export interface ExportChoice {
  content: ExportContent
  idsFormat: IdsFormat
  preset: ColumnPreset
  /** Columns ticked under "Custom…"; `null` until the user opens it (starts from the table's). */
  custom: string[] | null
}

/**
 * Always written with metadata, so the original studies can be credited: run accession, study
 * (BioProject) and PMID (`paper_pmid` in the data).
 */
export const LOCKED_COLUMNS: readonly string[] = [ID_COLUMN, 'study_accession', 'paper_pmid']

export const DEFAULT_CHOICE: ExportChoice = {
  content: 'metadata',
  idsFormat: 'txt',
  preset: 'table',
  custom: null,
}

// The last choice, kept for the session (page lifetime), so a repeat download is Download → Enter.
let remembered: ExportChoice = DEFAULT_CHOICE

export function rememberedChoice(): ExportChoice {
  return remembered
}

export function rememberChoice(choice: ExportChoice) {
  remembered = choice
}

export function exportFormatOf(choice: ExportChoice): ExportFormat {
  if (choice.content === 'metadata') return 'metadata-csv'
  return choice.idsFormat === 'csv' ? 'ids-csv' : 'ids-txt'
}

/**
 * Columns of a metadata export, in `columns.json` order (the table's order): the preset's columns
 * plus every locked column the preset leaves out, at its own position.
 */
export function resolveColumns(
  choice: ExportChoice,
  all: ColumnDef[],
  tableColumns: ColumnDef[],
): ColumnDef[] {
  if (choice.preset === 'all') return all
  const names =
    choice.preset === 'custom' && choice.custom ? choice.custom : tableColumns.map((c) => c.name)
  const chosen = new Set([...names, ...LOCKED_COLUMNS])
  return all.filter((c) => chosen.has(c.name))
}

/** Names written to the file, in order: only `run_accession` for sample IDs. */
export function fileColumns(format: ExportFormat, columns: ColumnDef[]): string[] {
  return format === 'metadata-csv' ? columns.map((c) => c.name) : [ID_COLUMN]
}

/** The table's sort when it sorts by a column the table shows (as the export bar did), else none. */
export function exportSort(sort: RowsSort | null, tableColumns: ColumnDef[]): RowsSort | null {
  return sort && tableColumns.some((c) => c.name === sort.column) ? sort : null
}

/** "Table sort: Age ↓", or "Run accession ↑" (the data's own order) when the table is unsorted. */
export function rowOrderLabel(sort: RowsSort | null, all: ColumnDef[]): string {
  if (!sort) return 'Run accession ↑'
  const label = all.find((c) => c.name === sort.column)?.label ?? sort.column
  return `Table sort: ${label} ${sort.dir === 'asc' ? '↑' : '↓'}`
}

const utf8 = new TextEncoder()

/**
 * Estimated file size in bytes, from each column's mean exported width over the whole dataset
 * (`ColumnInfo.meanBytes`): rows × (Σ widths + separators + line end) + header. TXT: rows × (ID
 * width + LF). O(columns), so it is recomputed for free on every change; always an estimate.
 */
export function estimateBytes(
  format: ExportFormat,
  rows: number,
  columns: string[],
  meanBytes: (name: string) => number,
): number {
  if (format === 'ids-txt') return rows * (meanBytes(ID_COLUMN) + 1)
  const header = utf8.encode(columns.map(csvField).join(',')).length + 2
  const perRow = columns.reduce((sum, name) => sum + meanBytes(name), 0) + columns.length - 1 + 2
  return header + rows * perRow
}

const UNITS = ['B', 'kB', 'MB', 'GB'] as const

/** Two significant figures with a decimal unit, prefixed with "≈": "≈ 1.3 MB", "≈ 45 kB". */
export function formatSize(bytes: number): string {
  let value = Number(Math.max(0, bytes).toPrecision(2))
  let unit = 0
  while (value >= 1000 && unit < UNITS.length - 1) {
    value /= 1000
    unit++
  }
  const text = unit === 0 || value >= 10 ? String(Math.round(value)) : value.toPrecision(2)
  return `≈ ${text} ${UNITS[unit]}`
}

/**
 * The first lines of the file as the worker writes them, from `getRows` cells (which give `null`
 * for unknown): categorical unknown is written `unknown`, other unknowns empty.
 */
export function previewLines(
  format: ExportFormat,
  columns: string[],
  rows: CellValue[][],
  isCategorical: (name: string) => boolean,
): string[] {
  const cell = (value: CellValue, name: string) =>
    value == null ? (isCategorical(name) ? 'unknown' : '') : String(value)
  if (format === 'ids-txt') return rows.map((r) => cell(r[0] ?? null, ID_COLUMN))
  return [
    columns.map(csvField).join(','),
    ...rows.map((r) => r.map((v, i) => csvField(cell(v, columns[i]!))).join(',')),
  ]
}

/** Data rows the preview shows: three lines in all, so two under a CSV header. */
export function previewRowCount(format: ExportFormat): number {
  return format === 'ids-txt' ? 3 : 2
}
