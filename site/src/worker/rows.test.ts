// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { categoricalColumn, createDataset, numericColumn, textColumn } from '../engine'
import {
  createRowSource,
  csvField,
  exportText,
  MEAN_BYTES_SAMPLE,
  meanFieldBytes,
  utf8Length,
  type RowsSort,
} from './rows'

const dataset = createDataset([
  textColumn('run_accession', ['R1', 'R2', 'R3', 'R4', 'R5'], 'id'),
  categoricalColumn('sex', ['male', null, 'female', 'male', 'female']),
  numericColumn('age_years', [31.2, null, 2, 31.2, 70]),
  numericColumn('read_count', [1e9, 5, null, 12, 7], true),
  textColumn('paper_pmid', ['100', '', '99', '1000', '99']),
  textColumn('note', ['a,b', 'say "hi"', 'line\nbreak', '', 'plain']),
])
const all = Uint32Array.from([0, 1, 2, 3, 4])

function ids(source: ReturnType<typeof createRowSource>, sel: Uint32Array, sort?: RowsSort) {
  return source.rows(sel, 0, 10, ['run_accession'], sort).map((r) => r[0])
}

describe('createRowSource', () => {
  it('returns cells with null for unknown and float32 values rounded', () => {
    const source = createRowSource(dataset)
    const rows = source.rows(all, 1, 2, ['run_accession', 'sex', 'age_years', 'paper_pmid'])
    expect(rows).toEqual([
      ['R2', null, null, null],
      ['R3', 'female', 2, '99'],
    ])
    expect(source.rows(all, 0, 1, ['age_years'])[0]).toEqual([31.2])
  })

  it('clamps offset and limit to the selection', () => {
    const source = createRowSource(dataset)
    expect(source.rows(all, 4, 10, ['run_accession'])).toEqual([['R5']])
    expect(source.rows(all, 9, 10, ['run_accession'])).toEqual([])
    expect(source.rows(all, 0, -1, ['run_accession'])).toEqual([])
  })

  it('sorts stably with unknown last in both directions', () => {
    const source = createRowSource(dataset)
    const asc = { column: 'sex', dir: 'asc' } as RowsSort
    const desc = { column: 'sex', dir: 'desc' } as RowsSort
    expect(ids(source, all, asc)).toEqual(['R3', 'R5', 'R1', 'R4', 'R2'])
    expect(ids(source, all, desc)).toEqual(['R1', 'R4', 'R3', 'R5', 'R2'])
    const age = { column: 'age_years', dir: 'desc' } as RowsSort
    expect(ids(source, all, age)).toEqual(['R5', 'R1', 'R4', 'R3', 'R2'])
  })

  it('sorts text numerically aware with empty last', () => {
    const source = createRowSource(dataset)
    const pmid = { column: 'paper_pmid', dir: 'asc' } as RowsSort
    expect(ids(source, all, pmid)).toEqual(['R3', 'R5', 'R1', 'R4', 'R2'])
  })

  it('sorts only the selection and caches the order per selection and sort', () => {
    const source = createRowSource(dataset)
    const sel = Uint32Array.from([1, 3, 4])
    const sort: RowsSort = { column: 'read_count', dir: 'asc' }
    expect(ids(source, sel, sort as never)).toEqual(['R2', 'R5', 'R4'])
    expect(source.order(sel, sort)).toBe(source.order(sel, { ...sort }))
    expect(source.order(sel, null)).toBe(sel)
  })

  it('rejects unknown columns', () => {
    const source = createRowSource(dataset)
    expect(() => source.rows(all, 0, 1, ['nope'])).toThrow(/unknown column nope/)
    expect(() => source.rows(all, 0, 1, ['sex'], { column: 'nope', dir: 'asc' })).toThrow()
  })
})

describe('export', () => {
  it('quotes CSV fields per RFC 4180', () => {
    expect(csvField('plain')).toBe('plain')
    expect(csvField('a,b')).toBe('"a,b"')
    expect(csvField('say "hi"')).toBe('"say ""hi"""')
    expect(csvField('x\r\ny')).toBe('"x\r\ny"')
  })

  it('writes metadata CSV with header, unknown categoricals and empty numerics', () => {
    const text = exportText(dataset, Uint32Array.from([0, 1, 2]), 'metadata-csv', [
      'run_accession',
      'sex',
      'age_years',
      'read_count',
      'note',
    ])
    expect(text).toBe(
      'run_accession,sex,age_years,read_count,note\r\n' +
        'R1,male,31.2,1000000000,"a,b"\r\n' +
        'R2,unknown,,5,"say ""hi"""\r\n' +
        'R3,female,2,,"line\nbreak"\r\n',
    )
  })

  it('writes sample IDs as TXT (no header) and CSV (header), in sort order', () => {
    const source = createRowSource(dataset)
    const sel = Uint32Array.from([0, 2, 4])
    expect(source.export(sel, 'ids-txt')).toBe('R1\nR3\nR5\n')
    expect(source.export(sel, 'ids-csv')).toBe('run_accession\r\nR1\r\nR3\r\nR5\r\n')
    expect(source.export(sel, 'ids-txt', undefined, { column: 'age_years', dir: 'asc' })).toBe(
      'R3\nR1\nR5\n',
    )
    expect(source.export(new Uint32Array(), 'ids-txt')).toBe('')
    expect(source.export(new Uint32Array(), 'ids-csv')).toBe('run_accession\r\n')
  })

  it('writes every column when no columns are given', () => {
    const source = createRowSource(dataset)
    const header = source.export(all, 'metadata-csv').split('\r\n')[0]
    expect(header).toBe('run_accession,sex,age_years,read_count,paper_pmid,note')
  })
})

describe('meanFieldBytes', () => {
  const mean = (name: string) => meanFieldBytes(dataset.byName[name]!, dataset.rowCount)

  it('counts UTF-8 bytes, not UTF-16 units', () => {
    expect(utf8Length('abc')).toBe(3)
    expect(utf8Length('é')).toBe(2)
    expect(utf8Length('€')).toBe(3)
    expect(utf8Length('😀')).toBe(4)
  })

  it('is the mean width of each field exactly as the export writes it', () => {
    expect(mean('run_accession')).toBe(2)
    // male, unknown, female, male, female
    expect(mean('sex')).toBeCloseTo((4 + 7 + 6 + 4 + 6) / 5)
    // 31.2, (empty), 2, 31.2, 70: float32 printed short
    expect(mean('age_years')).toBeCloseTo((4 + 0 + 1 + 4 + 2) / 5)
    // Quoted fields count their quotes: 5, 12, 12, 0, 5 bytes.
    expect(mean('note')).toBeCloseTo((5 + 12 + 12 + 0 + 5) / 5)
    // Sum of means = the real file size, less separators and line ends.
    const names = ['run_accession', 'sex', 'age_years', 'read_count', 'paper_pmid', 'note']
    const text = exportText(dataset, all, 'metadata-csv', names)
    const header = names.join(',').length + 2
    const perRow = names.reduce((s, n) => s + mean(n), 0) + names.length - 1 + 2
    expect(utf8Length(text)).toBe(Math.round(header + all.length * perRow))
  })

  it('samples evenly spaced rows of large text columns', () => {
    const n = MEAN_BYTES_SAMPLE * 3
    const values = Array.from({ length: n }, (_, i) => (i % 2 ? 'abcd' : 'ab'))
    const big = createDataset([textColumn('t', values)])
    expect(meanFieldBytes(big.byName.t!, n)).toBeCloseTo(3, 1)
    expect(meanFieldBytes(big.byName.t!, 0)).toBe(0)
  })
})
