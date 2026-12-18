import { describe, expect, it } from 'vitest'
import { formatCount, NOT_AVAILABLE } from './format'

describe('formatCount', () => {
  it('formats with thousands separators', () => {
    expect(formatCount(97123)).toBe('97,123')
    expect(formatCount(0)).toBe('0')
  })

  it('shows an en dash when the value is unknown', () => {
    expect(formatCount(null)).toBe(NOT_AVAILABLE)
    expect(formatCount(undefined)).toBe(NOT_AVAILABLE)
  })
})
