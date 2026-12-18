// @vitest-environment node
import { describe, expect, it } from 'vitest'
import {
  categoricalColumn,
  createDataset,
  createFilterEngine,
  evaluate,
  isActiveFilter,
  numericColumn,
  textColumn,
  transferables,
  type CategoricalColumn,
  type Dataset,
  type FilterState,
  type Results,
} from '.'

const N = NaN
// prettier-ignore
const rows = {
  run_accession: ['R0', 'R1', 'R2', 'R3', 'R4', 'R5'],
  paper_pmid:    ['1', '', null, '2', '', '3'],
  sex:           ['female', 'male', 'unknown', 'female', 'male', 'female'],
  country_iso3:  ['SWE', 'SWE', 'USA', 'USA', 'unknown', 'POL'],
  continent:     ['Europe', 'Europe', 'North America', 'North America', 'unknown', 'Europe'],
  study_accession: ['P1', 'P1', 'P2', 'P2', 'P3', 'P3'],
  age_years:     [30, N, 50, 70, 20, N],
  read_count:    [1e6, 2e6, N, 1e7, 5e5, 3e6],
}

function small(): Dataset {
  return createDataset([
    textColumn('run_accession', rows.run_accession, 'id'),
    textColumn('paper_pmid', rows.paper_pmid),
    categoricalColumn('sex', rows.sex),
    categoricalColumn('country_iso3', rows.country_iso3),
    categoricalColumn('continent', rows.continent),
    categoricalColumn('study_accession', rows.study_accession),
    numericColumn('age_years', rows.age_years),
    numericColumn('read_count', rows.read_count, true),
  ])
}

/** Counts by label for a categorical column (zero counts omitted). */
function byLabel(
  ds: Dataset,
  field: string,
  counts: Uint32Array | undefined,
): Record<string, number> {
  const col = ds.byName[field] as CategoricalColumn
  const out: Record<string, number> = {}
  col.values.forEach((v, code) => {
    const c = counts?.[code] ?? 0
    if (c > 0) out[v] = c
  })
  return out
}

function sel(r: Results): number[] {
  return [...r.selection]
}

describe('evaluate without filters', () => {
  const ds = small()
  const r = evaluate(ds, {})

  it('selects every row', () => {
    expect(r.total).toBe(6)
    expect(r.selectedCount).toBe(6)
    expect(sel(r)).toEqual([0, 1, 2, 3, 4, 5])
  })

  it('counts categories including unknown', () => {
    expect(byLabel(ds, 'sex', r.counts.sex)).toEqual({ female: 3, male: 2, unknown: 1 })
    expect(r.facets.sex).toBe(r.counts.sex)
  })

  it('counts distinct known studies and countries', () => {
    expect(r.studyCount).toBe(3)
    expect(r.countryCount).toBe(3)
  })

  it('aggregates the map by country_iso3', () => {
    expect(byLabel(ds, 'country_iso3', r.map)).toEqual({ SWE: 2, USA: 2, POL: 1, unknown: 1 })
  })

  it('reports completeness for every column kind', () => {
    expect(r.completeness.sex).toEqual({ known: 5, unknown: 1 })
    expect(r.completeness.age_years).toEqual({ known: 4, unknown: 2 })
    expect(r.completeness.read_count).toEqual({ known: 5, unknown: 1 })
    expect(r.completeness.paper_pmid).toEqual({ known: 3, unknown: 3 })
    expect(r.completeness.run_accession).toEqual({ known: 6, unknown: 0 })
  })

  it('reports timing', () => {
    expect(r.elapsedMs).toBeGreaterThanOrEqual(0)
  })
})

describe('set filters', () => {
  const ds = small()

  it('selects matching rows', () => {
    const r = evaluate(ds, { sex: { kind: 'set', values: ['female'] } })
    expect(sel(r)).toEqual([0, 3, 5])
    expect(byLabel(ds, 'sex', r.counts.sex)).toEqual({ female: 3 })
  })

  it('combines values with OR within a field', () => {
    const r = evaluate(ds, { sex: { kind: 'set', values: ['female', 'male'] } })
    expect(sel(r)).toEqual([0, 1, 3, 4, 5])
  })

  it('can select unknown explicitly', () => {
    const r = evaluate(ds, { sex: { kind: 'set', values: ['unknown'] } })
    expect(sel(r)).toEqual([2])
  })

  it('treats an empty value list as no filter', () => {
    const r = evaluate(ds, { sex: { kind: 'set', values: [] } })
    expect(r.selectedCount).toBe(6)
    expect(r.facets.sex).toBe(r.counts.sex)
  })

  it('selects nothing when no value exists in the data', () => {
    const r = evaluate(ds, { sex: { kind: 'set', values: ['other'] } })
    expect(r.selectedCount).toBe(0)
  })

  it('combines fields with AND', () => {
    const r = evaluate(ds, {
      sex: { kind: 'set', values: ['female'] },
      continent: { kind: 'set', values: ['Europe'] },
    })
    expect(sel(r)).toEqual([0, 5])
  })

  it('computes facet counts under the other filters only', () => {
    const r = evaluate(ds, {
      sex: { kind: 'set', values: ['female'] },
      continent: { kind: 'set', values: ['Europe'] },
    })
    // sex options under continent=Europe (rows 0, 1, 5)
    expect(byLabel(ds, 'sex', r.facets.sex)).toEqual({ female: 2, male: 1 })
    // continent options under sex=female (rows 0, 3, 5)
    expect(byLabel(ds, 'continent', r.facets.continent)).toEqual({
      Europe: 2,
      'North America': 1,
    })
    // unfiltered fields: facets equal the selection counts
    expect(byLabel(ds, 'study_accession', r.facets.study_accession)).toEqual({ P1: 1, P3: 1 })
    expect(r.facets.study_accession).toBe(r.counts.study_accession)
  })

  it('does not count rows that fail two filters in any facet', () => {
    // row 4 (male, unknown continent) fails both filters
    const r = evaluate(ds, {
      sex: { kind: 'set', values: ['female'] },
      continent: { kind: 'set', values: ['Europe'] },
    })
    expect(byLabel(ds, 'sex', r.facets.sex).male).toBe(1) // only row 1
    expect(byLabel(ds, 'continent', r.facets.continent).unknown).toBeUndefined()
  })
})

describe('range filters', () => {
  const ds = small()
  const range = (
    min: number | undefined,
    max: number | undefined,
    includeUnknown: boolean,
  ): FilterState => ({ age_years: { kind: 'range', min, max, includeUnknown } })

  it('keeps rows inside inclusive bounds and drops unknown by default', () => {
    expect(sel(evaluate(ds, range(30, 50, false)))).toEqual([0, 2])
  })

  it('adds unknown rows when includeUnknown is on', () => {
    expect(sel(evaluate(ds, range(30, 50, true)))).toEqual([0, 1, 2, 5])
  })

  it('supports open bounds', () => {
    expect(sel(evaluate(ds, range(50, undefined, false)))).toEqual([2, 3])
    expect(sel(evaluate(ds, range(undefined, 30, false)))).toEqual([0, 4])
  })

  it('without bounds and without unknown drops only unknown rows', () => {
    expect(sel(evaluate(ds, range(undefined, undefined, false)))).toEqual([0, 2, 3, 4])
  })

  it('without bounds and with unknown is not a filter', () => {
    expect(evaluate(ds, range(undefined, undefined, true)).selectedCount).toBe(6)
  })

  it('range facet histogram ignores its own filter but not the others', () => {
    const r = evaluate(
      ds,
      {
        ...range(60, 80, false),
        sex: { kind: 'set', values: ['female', 'male'] },
      },
      { histograms: { age_years: { binWidth: 10 } } },
    )
    expect(sel(r)).toEqual([3])
    const sum = (a: Uint32Array) => a.reduce((s, x) => s + x, 0)
    expect(sum(r.histograms.age_years!.counts)).toBe(1)
    expect(r.histograms.age_years!.unknown).toBe(0)
    // facet: rows with sex female/male = 0,1,3,4,5 → ages 30, NaN, 70, 20, NaN
    expect(sum(r.rangeFacets.age_years!.counts)).toBe(3)
    expect(r.rangeFacets.age_years!.unknown).toBe(2)
    // the range filter restricts the other facets
    expect(byLabel(ds, 'sex', r.facets.sex)).toEqual({ female: 1 })
  })
})

describe('histograms', () => {
  const ds = small()

  it('uses fixed-width bins aligned to the width', () => {
    const r = evaluate(ds, {}, { histograms: { age_years: { binWidth: 10 } } })
    const h = r.histograms.age_years!
    expect([...h.edges]).toEqual([20, 30, 40, 50, 60, 70])
    expect([...h.counts]).toEqual([1, 1, 0, 1, 1]) // 70 lands in the closed last bin
    expect(h.unknown).toBe(2)
    expect(h.scale).toBe('linear')
  })

  it('uses log bins for read_count by default', () => {
    const r = evaluate(ds, {})
    const h = r.histograms.read_count!
    expect(h.scale).toBe('log')
    expect(h.edges[0]).toBeCloseTo(5e5)
    expect(h.edges[h.edges.length - 1]).toBeCloseTo(1e7)
    expect(h.counts.reduce((s, x) => s + x, 0)).toBe(5)
    expect(h.unknown).toBe(1)
  })

  it('honours an explicit domain and bin count, clamping outliers', () => {
    const r = evaluate(ds, {}, { histograms: { age_years: { bins: 2, domain: [25, 55] } } })
    expect([...r.histograms.age_years!.edges]).toEqual([25, 40, 55])
    expect([...r.histograms.age_years!.counts]).toEqual([2, 2])
  })
})

describe('map aggregation', () => {
  const ds = small()

  it('ignores the country and continent filters', () => {
    const r = evaluate(ds, {
      country_iso3: { kind: 'set', values: ['SWE'] },
      continent: { kind: 'set', values: ['Europe'] },
    })
    expect(sel(r)).toEqual([0, 1])
    expect(byLabel(ds, 'country_iso3', r.map)).toEqual({ SWE: 2, USA: 2, POL: 1, unknown: 1 })
    expect(r.countryCount).toBe(1)
  })

  it('applies every other filter', () => {
    const r = evaluate(ds, {
      country_iso3: { kind: 'set', values: ['SWE'] },
      sex: { kind: 'set', values: ['female'] },
    })
    expect(sel(r)).toEqual([0])
    expect(byLabel(ds, 'country_iso3', r.map)).toEqual({ SWE: 1, USA: 1, POL: 1 })
  })

  it('can be configured', () => {
    const r = evaluate(
      ds,
      { continent: { kind: 'set', values: ['Europe'] } },
      { mapField: 'continent', mapIgnores: [] },
    )
    expect(byLabel(ds, 'continent', r.map)).toEqual({ Europe: 3 })
  })

  it('is empty when the map column is missing', () => {
    expect(evaluate(ds, {}, { mapField: 'nope' }).map.length).toBe(0)
    expect(evaluate(ds, {}, { mapField: 'nope' }).countryCount).toBe(0)
  })
})

describe('edge cases', () => {
  it('handles everything filtered out', () => {
    const ds = small()
    const r = evaluate(ds, {
      sex: { kind: 'set', values: ['female'] },
      continent: { kind: 'set', values: ['North America'] },
      age_years: { kind: 'range', min: 0, max: 10, includeUnknown: false },
    })
    expect(r.selectedCount).toBe(0)
    expect(r.selection.length).toBe(0)
    expect(r.studyCount).toBe(0)
    expect(r.countryCount).toBe(0)
    expect(r.completeness.sex).toEqual({ known: 0, unknown: 0 })
    expect(r.completeness.paper_pmid).toEqual({ known: 0, unknown: 0 })
    expect([...r.counts.sex!].every((c) => c === 0)).toBe(true)
  })

  it('handles an empty dataset', () => {
    const empty = createDataset([
      categoricalColumn('sex', []),
      numericColumn('age_years', []),
      textColumn('run_accession', [], 'id'),
    ])
    const r = evaluate(empty, {
      sex: { kind: 'set', values: ['female'] },
      age_years: { kind: 'range', min: 1, includeUnknown: true },
    })
    expect(r.total).toBe(0)
    expect(r.selectedCount).toBe(0)
    expect(byLabel(empty, 'sex', r.facets.sex)).toEqual({})
    expect(r.histograms.age_years!.counts.length).toBeGreaterThan(0)
    expect(createDataset([]).rowCount).toBe(0)
  })

  it('rejects filters on unknown columns or of the wrong kind', () => {
    const ds = small()
    expect(() => evaluate(ds, { nope: { kind: 'set', values: ['x'] } })).toThrow(/unknown column/)
    expect(() => evaluate(ds, { age_years: { kind: 'set', values: ['1'] } })).toThrow(/cannot/)
    expect(() => evaluate(ds, { sex: { kind: 'range', min: 1, includeUnknown: true } })).toThrow(
      /cannot/,
    )
    expect(() => evaluate(ds, { run_accession: { kind: 'set', values: ['R1'] } })).toThrow(/cannot/)
  })

  it('isActiveFilter recognises no-op filters', () => {
    expect(isActiveFilter(undefined)).toBe(false)
    expect(isActiveFilter({ kind: 'set', values: [] })).toBe(false)
    expect(isActiveFilter({ kind: 'range', includeUnknown: true })).toBe(false)
    expect(isActiveFilter({ kind: 'range', includeUnknown: false })).toBe(true)
    expect(isActiveFilter({ kind: 'range', min: 0, includeUnknown: true })).toBe(true)
  })
})

describe('stateful engine', () => {
  it('gives the same answers as one-shot evaluate across changing filters', () => {
    const ds = small()
    const engine = createFilterEngine(ds)
    const states: FilterState[] = [
      { sex: { kind: 'set', values: ['female'] } },
      { sex: { kind: 'set', values: ['female'] } },
      { sex: { kind: 'set', values: ['male'] } },
      {
        sex: { kind: 'set', values: ['male'] },
        age_years: { kind: 'range', min: 25, includeUnknown: true },
      },
      {},
    ]
    for (const f of states) {
      expect(sel(engine.evaluate(f))).toEqual(sel(evaluate(ds, f)))
    }
  })

  it('returns fresh arrays each call (safe to transfer)', () => {
    const engine = createFilterEngine(small())
    const a = engine.evaluate({})
    const b = engine.evaluate({})
    expect(a.selection.buffer).not.toBe(b.selection.buffer)
    expect(a.histograms.age_years!.edges.buffer).not.toBe(b.histograms.age_years!.edges.buffer)
  })

  it('lists each transferable buffer once', () => {
    const r = evaluate(small(), { sex: { kind: 'set', values: ['female'] } })
    const list = transferables(r)
    expect(new Set(list).size).toBe(list.length)
    expect(list).toContain(r.selection.buffer)
    expect(list).toContain(r.facets.sex!.buffer)
    expect(list).toContain(r.counts.sex!.buffer)
  })
})

// Cross-check against a naive row-by-row implementation on random data.
describe('matches a naive reference implementation', () => {
  function rng(seed: number) {
    let s = seed >>> 0
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0
      return s / 2 ** 32
    }
  }

  it('for random datasets and filters', () => {
    const rand = rng(42)
    const n = 1500
    const pick = <T>(xs: T[]) => xs[Math.floor(rand() * xs.length)]!
    const sexV = ['female', 'male', 'unknown']
    const isoV = ['SWE', 'POL', 'USA', 'CHN', 'unknown']
    const contOf: Record<string, string> = {
      SWE: 'Europe',
      POL: 'Europe',
      USA: 'North America',
      CHN: 'Asia',
      unknown: 'unknown',
    }
    const sex = Array.from({ length: n }, () => pick(sexV))
    const iso = Array.from({ length: n }, () => pick(isoV))
    const cont = iso.map((c) => contOf[c]!)
    const age = Array.from({ length: n }, () => (rand() < 0.3 ? NaN : Math.round(rand() * 90)))
    const ds = createDataset([
      categoricalColumn('sex', sex),
      categoricalColumn('country_iso3', iso),
      categoricalColumn('continent', cont),
      numericColumn('age_years', age),
    ])
    const engine = createFilterEngine(ds)

    for (let t = 0; t < 60; t++) {
      const filters: FilterState = {}
      if (rand() < 0.6) filters.sex = { kind: 'set', values: sexV.filter(() => rand() < 0.5) }
      if (rand() < 0.6)
        filters.country_iso3 = { kind: 'set', values: isoV.filter(() => rand() < 0.5) }
      if (rand() < 0.4) filters.continent = { kind: 'set', values: ['Europe', 'Asia'] }
      if (rand() < 0.6) {
        const lo = Math.round(rand() * 60)
        filters.age_years = {
          kind: 'range',
          min: rand() < 0.8 ? lo : undefined,
          max: rand() < 0.8 ? lo + 20 : undefined,
          includeUnknown: rand() < 0.5,
        }
      }
      const pass = (field: string, i: number): boolean => {
        const f = filters[field]
        if (!isActiveFilter(f)) return true
        if (f.kind === 'set') {
          const v = field === 'sex' ? sex[i] : field === 'continent' ? cont[i] : iso[i]
          return f.values.includes(v!)
        }
        const v = age[i]!
        if (Number.isNaN(v)) return f.includeUnknown
        return v >= (f.min ?? -Infinity) && v <= (f.max ?? Infinity)
      }
      const fields = ['sex', 'country_iso3', 'continent', 'age_years']
      const r = engine.evaluate(filters)

      const expectedSel: number[] = []
      const expectedFacetSex: Record<string, number> = {}
      const expectedMap: Record<string, number> = {}
      for (let i = 0; i < n; i++) {
        if (fields.every((f) => pass(f, i))) expectedSel.push(i)
        if (fields.every((f) => f === 'sex' || pass(f, i))) {
          expectedFacetSex[sex[i]!] = (expectedFacetSex[sex[i]!] ?? 0) + 1
        }
        if (pass('sex', i) && pass('age_years', i)) {
          expectedMap[iso[i]!] = (expectedMap[iso[i]!] ?? 0) + 1
        }
      }
      expect(sel(r)).toEqual(expectedSel)
      expect(byLabel(ds, 'sex', r.facets.sex)).toEqual(expectedFacetSex)
      expect(byLabel(ds, 'country_iso3', r.map)).toEqual(expectedMap)
      const facetAgeTotal =
        r.rangeFacets.age_years!.counts.reduce((s, x) => s + x, 0) +
        r.rangeFacets.age_years!.unknown
      let expectedAgeFacet = 0
      for (let i = 0; i < n; i++) {
        if (fields.every((f) => f === 'age_years' || pass(f, i))) expectedAgeFacet++
      }
      expect(facetAgeTotal).toBe(expectedAgeFacet)
    }
  })
})
