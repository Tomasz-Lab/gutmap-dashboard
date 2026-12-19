import { describe, expect, it } from 'vitest'
import type { FilterState } from '../engine'
import type { ColumnInfo } from '../worker/protocol'
import {
  decodeFilters,
  decodeRange,
  encodeRange,
  filterParams,
  replaceFilterParams,
  sanitizeFilters,
} from './urlFilters'

const roundTrip = (filters: FilterState) => decodeFilters(replaceFilterParams('', filters))

describe('URL filter encoding', () => {
  it('encodes the full state compactly, in a fixed order', () => {
    const filters: FilterState = {
      read_count: { kind: 'range', min: 1e6, includeUnknown: false },
      sex: { kind: 'set', values: ['female', 'unknown'] },
      age_years: { kind: 'range', min: 20, max: 60, includeUnknown: true },
      country_iso3: { kind: 'set', values: ['SWE', 'USA'] },
    }
    expect(replaceFilterParams('', filters)).toBe(
      '?v=1&age=20-60~u&sex=female,unknown&country=SWE,USA&depth=1000000-',
    )
  })

  it('round-trips every field and filter shape', () => {
    const filters: FilterState = {
      age_years: { kind: 'range', min: 0.5, max: 60, includeUnknown: true },
      sex: { kind: 'set', values: ['male'] },
      bmi: { kind: 'range', max: 25.5, includeUnknown: false },
      continent: { kind: 'set', values: ['North America'] },
      country_iso3: { kind: 'set', values: ['DEU'] },
      health_label: { kind: 'set', values: ['crohn, ileal', 'population-based cohort', 'ünïcode'] },
      antibiotics: { kind: 'set', values: ['no', 'unknown'] },
      study_accession: { kind: 'set', values: ['PRJEB1&2', 'PRJNA=3'] },
      read_count: { kind: 'range', includeUnknown: false },
    }
    expect(roundTrip(filters)).toEqual(filters)
  })

  it('escapes commas, ampersands and spaces inside values', () => {
    const params = filterParams({ health_label: { kind: 'set', values: ['a, b', 'c&d'] } })
    expect(params).toEqual(['health=a%2C%20b,c%26d'])
  })

  it('skips inactive filters and fields without a URL key', () => {
    const filters: FilterState = {
      sex: { kind: 'set', values: [] },
      age_years: { kind: 'range', includeUnknown: true },
      diet: { kind: 'set', values: ['vegan'] },
    }
    expect(replaceFilterParams('', filters)).toBe('')
  })

  it('keeps foreign parameters and drops its own when no filter is left', () => {
    const search = '?tab=table&v=1&sex=male&x'
    expect(replaceFilterParams(search, {})).toBe('?tab=table&x')
    expect(replaceFilterParams(search, { sex: { kind: 'set', values: ['female'] } })).toBe(
      '?tab=table&x&v=1&sex=female',
    )
  })
})

describe('URL filter decoding', () => {
  it('ignores URLs without the supported version', () => {
    expect(decodeFilters('?sex=female')).toEqual({})
    expect(decodeFilters('?v=2&sex=female')).toEqual({})
    expect(decodeFilters('')).toEqual({})
  })

  it('ignores unknown keys, malformed ranges and undecodable values', () => {
    expect(
      decodeFilters('?v=1&foo=bar&age=oops&bmi=1-2-3&depth=abc-&sex=%E0%A4%A,female,,female'),
    ).toEqual({ sex: { kind: 'set', values: ['female'] } })
  })

  it('uses the first occurrence of a repeated key', () => {
    expect(decodeFilters('v=1&sex=male&sex=female')).toEqual({
      sex: { kind: 'set', values: ['male'] },
    })
  })

  it('decodes `+` as a space', () => {
    expect(decodeFilters('?v=1&continent=North+America')).toEqual({
      continent: { kind: 'set', values: ['North America'] },
    })
  })

  it('reads exponents with a plus sign in ranges', () => {
    expect(decodeFilters('?v=1&depth=1e+6-2.5e%2B9')).toEqual({
      read_count: { kind: 'range', min: 1e6, max: 2.5e9, includeUnknown: false },
    })
  })

  it('drops ranges that do not filter (no bounds, unknown kept)', () => {
    expect(decodeFilters('?v=1&age=-~u')).toEqual({})
    expect(decodeFilters('?v=1&age=-')).toEqual({
      age_years: { kind: 'range', includeUnknown: false },
    })
  })
})

describe('ranges', () => {
  it.each([
    [{ min: 20, max: 60, includeUnknown: true }, '20-60~u'],
    [{ min: 20, includeUnknown: false }, '20-'],
    [{ max: 60, includeUnknown: true }, '-60~u'],
    [{ min: -5, max: -1, includeUnknown: false }, '-5--1'],
    [{ min: 1e-7, max: 2.5e21, includeUnknown: false }, '1e-7-2.5e+21'],
  ])('round-trips %j as %s', (range, text) => {
    const filter = { kind: 'range' as const, ...range }
    expect(encodeRange(filter)).toBe(text)
    expect(decodeRange(text)).toEqual(filter)
  })

  it('swaps reversed bounds and rejects junk', () => {
    expect(decodeRange('60-20')).toEqual({ kind: 'range', min: 20, max: 60, includeUnknown: false })
    for (const junk of ['', '20', '20-60~x', 'a-b', '1e-', 'Infinity-', '--', '20-60~u~u']) {
      expect(decodeRange(junk)).toBeNull()
    }
  })
})

describe('sanitizeFilters', () => {
  const columns: Record<string, ColumnInfo> = {
    sex: { name: 'sex', kind: 'cat', values: ['unknown', 'female', 'male'] },
    age_years: { name: 'age_years', kind: 'num', extent: { min: 0, max: 90 } },
  }

  it('drops unknown values, missing columns and kind mismatches', () => {
    const filters: FilterState = {
      sex: { kind: 'set', values: ['female', 'alien'] },
      age_years: { kind: 'set', values: ['20'] },
      bmi: { kind: 'range', min: 20, includeUnknown: true },
    }
    expect(sanitizeFilters(filters, columns)).toEqual({
      sex: { kind: 'set', values: ['female'] },
    })
    expect(sanitizeFilters({ sex: { kind: 'set', values: ['alien'] } }, columns)).toEqual({})
  })

  it('returns the same object when everything fits', () => {
    const filters: FilterState = {
      sex: { kind: 'set', values: ['male', 'unknown'] },
      age_years: { kind: 'range', max: 30, includeUnknown: false },
    }
    expect(sanitizeFilters(filters, columns)).toBe(filters)
  })
})
