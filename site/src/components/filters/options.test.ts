import { describe, expect, it } from 'vitest'
import {
  groupState,
  matchesQuery,
  normalizeSearch,
  toggleGroup,
  toggleValue,
  unknownLast,
} from './options'
import { enaBrowserUrl } from './links'

describe('set-filter helpers', () => {
  it('moves unknown last', () => {
    const out = unknownLast([{ value: 'unknown' }, { value: 'female' }, { value: 'male' }])
    expect(out.map((o) => o.value)).toEqual(['female', 'male', 'unknown'])
  })

  it('normalises and matches search terms', () => {
    expect(normalizeSearch("  Côte d'Ivoire ")).toBe("cote d'ivoire")
    expect(matchesQuery('united states of america', 'stat amer')).toBe(true)
    expect(matchesQuery('germany', 'fra')).toBe(false)
    expect(matchesQuery('anything', '')).toBe(true)
  })

  it('computes tri-state group selection', () => {
    expect(groupState(['a', 'b'], new Set())).toBe('none')
    expect(groupState(['a', 'b'], new Set(['a']))).toBe('some')
    expect(groupState(['a', 'b'], new Set(['a', 'b', 'c']))).toBe('all')
  })

  it('toggles values and groups', () => {
    expect(toggleValue(['a'], 'b')).toEqual(['a', 'b'])
    expect(toggleValue(['a', 'b'], 'a')).toEqual(['b'])
    expect(toggleGroup(['x', 'a'], ['a', 'b'])).toEqual(['x', 'a', 'b'])
    expect(toggleGroup(['x', 'a', 'b'], ['a', 'b'])).toEqual(['x'])
  })

  it('builds ENA links', () => {
    expect(enaBrowserUrl('PRJEB1234')).toBe('https://www.ebi.ac.uk/ena/browser/view/PRJEB1234')
  })
})
