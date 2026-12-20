import { describe, expect, it } from 'vitest'
import { mapCounts, mapDisplay, selectedCountries, toggleCountry } from './countries'

const values = ['unknown', 'SWE', 'USA', 'POL']

describe('mapCounts', () => {
  it('maps dictionary codes to ISO3 counts and sums the total', () => {
    expect(mapCounts(Uint32Array.from([2, 5, 0, 3]), values)).toEqual({
      counts: { unknown: 2, SWE: 5, POL: 3 },
      total: 10,
      unknown: 2,
    })
  })

  it('handles an empty map (no country column)', () => {
    expect(mapCounts(new Uint32Array(0), [])).toEqual({ counts: {}, total: 0, unknown: 0 })
  })
})

describe('mapDisplay', () => {
  // Rows per code under the other filters (results.map) …
  const map = Uint32Array.from([2, 5, 4, 3])

  it('colours every country under the other filters when there is no country filter', () => {
    expect(mapDisplay(map, Uint32Array.from([1, 2, 0, 3]), values, [])).toEqual({
      counts: { unknown: 2, SWE: 5, USA: 4, POL: 3 },
      addable: null,
      total: 14,
      unknown: 2,
    })
  })

  it('colours only the selected country, with its count under all filters', () => {
    // … and under all filters (results.counts.country_iso3) with SWE selected.
    expect(mapDisplay(map, Uint32Array.from([0, 5, 0, 0]), values, ['SWE'])).toEqual({
      counts: { SWE: 5 },
      addable: { USA: 4, POL: 3 },
      total: 5,
      unknown: 0,
    })
  })

  it('handles three selected countries, one of them with no samples', () => {
    const map3 = Uint32Array.from([2, 5, 0, 3])
    expect(mapDisplay(map3, Uint32Array.from([0, 5, 0, 3]), values, ['SWE', 'USA', 'POL'])).toEqual(
      { counts: { SWE: 5, POL: 3 }, addable: {}, total: 8, unknown: 0 },
    )
  })

  it('uses the selection counts, not the map, for selected countries', () => {
    // e.g. a continent filter from Ask, which the map ignores like the country filter.
    expect(mapDisplay(map, Uint32Array.from([0, 1, 0, 0]), values, ['SWE'])).toMatchObject({
      counts: { SWE: 1 },
      total: 1,
    })
  })

  it('falls back to the map counts without selection counts', () => {
    expect(mapDisplay(map, undefined, values, ['USA'])).toEqual({
      counts: { USA: 4 },
      addable: { SWE: 5, POL: 3 },
      total: 4,
      unknown: 0,
    })
  })
})

describe('selectedCountries', () => {
  it('reads the set filter on country_iso3', () => {
    expect(selectedCountries({ country_iso3: { kind: 'set', values: ['SWE'] } })).toEqual(['SWE'])
    expect(selectedCountries({ sex: { kind: 'set', values: ['female'] } })).toEqual([])
  })
})

describe('toggleCountry', () => {
  it('adds a country to the set', () => {
    expect(toggleCountry([], 'SWE', values)).toEqual({ kind: 'set', values: ['SWE'] })
    expect(toggleCountry(['SWE'], 'USA', values)).toEqual({ kind: 'set', values: ['SWE', 'USA'] })
  })

  it('removes a selected country and clears the filter when none are left', () => {
    expect(toggleCountry(['SWE', 'USA'], 'SWE', values)).toEqual({ kind: 'set', values: ['USA'] })
    expect(toggleCountry(['SWE'], 'SWE', values)).toBeNull()
  })

  it('ignores shapes that are not in the data (or not ISO codes)', () => {
    expect(toggleCountry([], 'FRA', values)).toBeUndefined()
    expect(toggleCountry([], 'CYN', values)).toBeUndefined()
    expect(toggleCountry([], 'unknown', values)).toBeUndefined()
  })
})
