import { describe, expect, it } from 'vitest'
import { mapCounts, selectedCountries, toggleCountry } from './countries'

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
