// @vitest-environment node
import { describe, expect, it } from 'vitest'
import {
  binLayout,
  binOf,
  buildColumn,
  categoricalColumn,
  createDataset,
  knownExtent,
  numericColumn,
  textColumn,
  topN,
  UNKNOWN,
} from '.'

describe('column builders', () => {
  it('encodes categoricals with unknown at code 0, mapping null and empty to unknown', () => {
    const c = categoricalColumn('sex', ['male', null, '', 'female', 'male', undefined, 'unknown'])
    expect(c.values).toEqual([UNKNOWN, 'male', 'female'])
    expect(c.unknownCode).toBe(0)
    expect([...c.codes]).toEqual([1, 0, 0, 2, 1, 0, 0])
  })

  it('always has an unknown value even when the data has none', () => {
    expect(categoricalColumn('x', ['a']).values).toContain(UNKNOWN)
  })

  it('rejects more categories than Uint16 codes allow', () => {
    const many = Array.from({ length: 0x10000 }, (_, i) => `v${i}`)
    expect(() => categoricalColumn('big', many)).toThrow(RangeError)
  })

  it('maps numerics, bigint and missing values', () => {
    const c = numericColumn('n', [1.5, null, undefined, 3n, Infinity, 'x'], true)
    expect(c.values).toBeInstanceOf(Float64Array)
    expect([...c.values]).toEqual([1.5, NaN, NaN, 3, NaN, NaN])
    expect(numericColumn('f', [1]).values).toBeInstanceOf(Float32Array)
  })

  it('maps text nulls to empty strings', () => {
    const c = textColumn('t', ['a', null, undefined, 12])
    expect(c.values).toEqual(['a', '', '', '12'])
    expect(c.kind).toBe('text')
  })

  it('buildColumn dispatches on kind', () => {
    expect(buildColumn('a', 'cat', ['x']).kind).toBe('cat')
    expect(buildColumn('a', 'num', [1]).kind).toBe('num')
    expect(buildColumn('a', 'id', ['x']).kind).toBe('id')
    expect(buildColumn('a', 'text', ['x']).kind).toBe('text')
  })

  it('createDataset checks lengths and names', () => {
    expect(() => createDataset([textColumn('a', ['x']), textColumn('b', [])])).toThrow(/rows/)
    expect(() => createDataset([textColumn('a', ['x']), textColumn('a', ['y'])])).toThrow(
      /duplicate/,
    )
    const ds = createDataset([textColumn('a', ['x', 'y'])])
    expect(ds.rowCount).toBe(2)
    expect(ds.byName.a).toBe(ds.columns[0])
  })
})

describe('histogram layout', () => {
  it('computes the known extent', () => {
    expect(knownExtent(new Float32Array([NaN, -2, 0, 5]))).toEqual({
      min: -2,
      max: 5,
      positiveMin: 5,
    })
    const none = knownExtent(new Float32Array([NaN]))
    expect(none.min).toBeNaN()
    expect(knownExtent(new Float32Array([-1, 0])).positiveMin).toBeNaN()
  })

  it('falls back to a unit domain when there are no known values', () => {
    const lin = binLayout(numericColumn('x', [NaN, NaN]))
    expect(lin.edges[0]).toBe(0)
    expect(lin.edges[lin.edges.length - 1]).toBe(1)
    const log = binLayout(numericColumn('read_count', [NaN]))
    expect(log.scale).toBe('log')
    expect(log.edges[0]).toBe(1)
    expect(log.edges[log.edges.length - 1]).toBe(10)
  })

  it('widens a single-value domain', () => {
    const l = binLayout(numericColumn('x', [4, 4]), { bins: 4 })
    expect(l.edges[0]).toBe(4)
    expect(l.edges[4]).toBe(5)
    const w = binLayout(numericColumn('x', [10, 10]), { binWidth: 5 })
    expect([...w.edges]).toEqual([10, 15])
  })

  it('log scale puts non-positive values in the first bin and clamps above', () => {
    const l = binLayout(numericColumn('x', [1, 1000]), { scale: 'log', bins: 3 })
    expect(l.edges[1]).toBeCloseTo(10)
    expect(binOf(l, 0)).toBe(0)
    expect(binOf(l, -5)).toBe(0)
    expect(binOf(l, 50)).toBe(1)
    expect(binOf(l, 1e9)).toBe(2)
  })

  it('log scale repairs an invalid explicit domain', () => {
    const l = binLayout(numericColumn('x', [1]), { scale: 'log', domain: [0, 0] })
    expect(l.edges[0]).toBe(1)
    expect(l.edges[l.edges.length - 1]).toBe(10)
  })
})

describe('topN', () => {
  const values = ['unknown', 'a', 'b', 'c', 'd', 'zero']
  const counts = [5, 10, 30, 10, 2, 0]

  it('keeps the top n, folds the rest into other and shows unknown separately', () => {
    expect(topN(values, counts, 2)).toEqual([
      { label: 'b', count: 30 },
      { label: 'a', count: 10 },
      { label: 'other', count: 12 },
      { label: 'unknown', count: 5 },
    ])
  })

  it('omits other when everything fits, and zero counts', () => {
    expect(topN(values, counts, 10).map((b) => b.label)).toEqual(['b', 'a', 'c', 'd', 'unknown'])
  })

  it('omits unknown when it is zero and handles n = 0', () => {
    expect(topN(['unknown', 'a'], [0, 3], 0)).toEqual([{ label: 'other', count: 3 }])
  })
})
