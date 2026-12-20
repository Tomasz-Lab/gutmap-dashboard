// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { categoricalColumn, createDataset, numericColumn, textColumn } from '../../engine'
import { createRowSource, meanFieldBytes, utf8Length } from '../../worker/rows'
import type { ColumnDef } from '../table/tableView'
import {
  DEFAULT_CHOICE,
  estimateBytes,
  exportFormatOf,
  exportSort,
  fileColumns,
  formatSize,
  LOCKED_COLUMNS,
  previewLines,
  rememberChoice,
  rememberedChoice,
  resolveColumns,
  rowOrderLabel,
  type ExportChoice,
} from './exportConfig'

const def = (name: string, label = name, defaultVisible = false): ColumnDef => ({
  name,
  label,
  kind: 'text',
  group: 'identity',
  defaultVisible,
})

// `columns.json` order, as in the real data.
const all = [
  def('run_accession', 'Run accession'),
  def('sample_accession'),
  def('study_accession', 'Study (BioProject)'),
  def('dataset'),
  def('paper_pmid', 'PMID'),
  def('country'),
  def('sex', 'Sex'),
  def('age_years', 'Age'),
]
const byName = (...names: string[]) => all.filter((c) => names.includes(c.name))
const names = (cols: ColumnDef[]) => cols.map((c) => c.name)
const choice = (patch: Partial<ExportChoice>): ExportChoice => ({ ...DEFAULT_CHOICE, ...patch })

describe('resolveColumns', () => {
  it('uses the table columns in table order', () => {
    const table = byName('run_accession', 'study_accession', 'paper_pmid', 'sex')
    expect(names(resolveColumns(choice({ preset: 'table' }), all, table))).toEqual([
      'run_accession',
      'study_accession',
      'paper_pmid',
      'sex',
    ])
  })

  it('adds back locked columns the table hides, at their own position', () => {
    const table = byName('dataset', 'sex', 'age_years')
    expect(names(resolveColumns(choice({ preset: 'table' }), all, table))).toEqual([
      'run_accession',
      'study_accession',
      'dataset',
      'paper_pmid',
      'sex',
      'age_years',
    ])
  })

  it('locks the credit columns into a custom pick too', () => {
    const custom = choice({ preset: 'custom', custom: ['age_years', 'country'] })
    expect(names(resolveColumns(custom, all, []))).toEqual([
      'run_accession',
      'study_accession',
      'paper_pmid',
      'country',
      'age_years',
    ])
    for (const locked of LOCKED_COLUMNS) {
      expect(names(resolveColumns(choice({ preset: 'custom', custom: [] }), all, []))).toContain(
        locked,
      )
    }
  })

  it('starts "Custom…" from the table columns and "All" is every column', () => {
    const table = byName('run_accession', 'sex')
    expect(names(resolveColumns(choice({ preset: 'custom', custom: null }), all, table))).toEqual(
      names(byName('run_accession', 'study_accession', 'paper_pmid', 'sex')),
    )
    expect(resolveColumns(choice({ preset: 'all' }), all, table)).toBe(all)
  })
})

describe('formats, sort and labels', () => {
  it('maps the choice to the worker format and the written columns', () => {
    expect(exportFormatOf(choice({ content: 'ids', idsFormat: 'txt' }))).toBe('ids-txt')
    expect(exportFormatOf(choice({ content: 'ids', idsFormat: 'csv' }))).toBe('ids-csv')
    expect(exportFormatOf(choice({ content: 'metadata', idsFormat: 'txt' }))).toBe('metadata-csv')
    expect(fileColumns('ids-csv', all)).toEqual(['run_accession'])
    expect(fileColumns('metadata-csv', byName('run_accession', 'sex'))).toEqual([
      'run_accession',
      'sex',
    ])
  })

  it('keeps the table sort only when the table shows that column', () => {
    const sort = { column: 'age_years', dir: 'desc' } as const
    expect(exportSort(sort, byName('age_years'))).toBe(sort)
    expect(exportSort(sort, byName('sex'))).toBeNull()
    expect(exportSort(null, all)).toBeNull()
    expect(rowOrderLabel(sort, all)).toBe('Table sort: Age ↓')
    expect(rowOrderLabel({ column: 'sex', dir: 'asc' }, all)).toBe('Table sort: Sex ↑')
    expect(rowOrderLabel(null, all)).toBe('Run accession ↑')
  })

  it('remembers the last choice for the session', () => {
    const next = choice({ content: 'ids', idsFormat: 'csv' })
    rememberChoice(next)
    expect(rememberedChoice()).toBe(next)
    rememberChoice(DEFAULT_CHOICE)
  })
})

describe('formatSize', () => {
  it('rounds to two significant figures with a decimal unit', () => {
    expect(formatSize(0)).toBe('≈ 0 B')
    expect(formatSize(847)).toBe('≈ 850 B')
    expect(formatSize(1234)).toBe('≈ 1.2 kB')
    expect(formatSize(45_670)).toBe('≈ 46 kB')
    expect(formatSize(999_600)).toBe('≈ 1.0 MB')
    expect(formatSize(1_284_000)).toBe('≈ 1.3 MB')
    expect(formatSize(123_456_789)).toBe('≈ 120 MB')
    expect(formatSize(4.2e9)).toBe('≈ 4.2 GB')
  })
})

// A dataset with quoting, unknowns and float32 values, exported by the worker's own code.
const n = 400
const dataset = createDataset([
  textColumn(
    'run_accession',
    Array.from({ length: n }, (_, i) => `SRRSYN${String(i + 1).padStart(7, '0')}`),
    'id',
  ),
  categoricalColumn(
    'study_accession',
    Array.from({ length: n }, (_, i) => (i % 7 === 0 ? null : `PRJSYN${i % 13}`)),
  ),
  textColumn(
    'paper_pmid',
    Array.from({ length: n }, (_, i) => (i % 5 === 0 ? '' : String(99_000_000 + (i % 13)))),
  ),
  categoricalColumn(
    'health',
    Array.from({ length: n }, (_, i) => ['healthy', 'Crohn’s disease', 'IBD, other', null][i % 4]!),
  ),
  numericColumn(
    'age_years',
    Array.from({ length: n }, (_, i) => (i % 9 === 0 ? null : (i % 80) + 0.1)),
    false,
  ),
])

describe('estimateBytes against the real export', () => {
  const source = createRowSource(dataset)
  const mean = (name: string) => meanFieldBytes(dataset.byName[name]!, dataset.rowCount)
  const cols = ['run_accession', 'study_accession', 'paper_pmid', 'health', 'age_years']
  const selections = {
    all: Uint32Array.from({ length: n }, (_, i) => i),
    half: Uint32Array.from({ length: n / 2 }, (_, i) => i * 2),
    few: Uint32Array.from([3, 50, 51, 399]),
  }

  for (const [label, sel] of Object.entries(selections)) {
    it(`is within 25 % for TXT, ID CSV and metadata CSV (${label})`, () => {
      for (const format of ['ids-txt', 'ids-csv', 'metadata-csv'] as const) {
        const columns = format === 'metadata-csv' ? cols : ['run_accession']
        const real = utf8Length(source.export(sel, format, columns))
        const estimate = estimateBytes(format, sel.length, columns, mean)
        expect(Math.abs(estimate - real) / real).toBeLessThan(0.25)
      }
    })
  }

  it('is exact on the whole dataset', () => {
    const real = utf8Length(source.export(selections.all, 'metadata-csv', cols))
    expect(Math.round(estimateBytes('metadata-csv', n, cols, mean))).toBe(real)
    expect(estimateBytes('ids-txt', 0, ['run_accession'], mean)).toBe(0)
  })
})

describe('previewLines', () => {
  it('matches the first lines of the real file, unknowns and quoting included', () => {
    const source = createRowSource(dataset)
    const sel = Uint32Array.from([0, 1, 2, 3])
    const cols = ['run_accession', 'study_accession', 'paper_pmid', 'health', 'age_years']
    const isCat = (name: string) => dataset.byName[name]!.kind === 'cat'
    const rows = source.rows(sel, 0, 2, cols)
    const file = source.export(sel, 'metadata-csv', cols).split('\r\n')
    expect(previewLines('metadata-csv', cols, rows, isCat)).toEqual(file.slice(0, 3))

    const ids = source.rows(sel, 0, 3, ['run_accession'])
    const txt = source.export(sel, 'ids-txt').split('\n')
    expect(previewLines('ids-txt', ['run_accession'], ids, isCat)).toEqual(txt.slice(0, 3))
    const csv = source.export(sel, 'ids-csv').split('\r\n')
    expect(previewLines('ids-csv', ['run_accession'], ids.slice(0, 2), isCat)).toEqual(
      csv.slice(0, 3),
    )
  })
})
