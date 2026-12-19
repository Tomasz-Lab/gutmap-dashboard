import { describe, expect, it } from 'vitest'
import {
  formatRangeValue,
  fractionToValue,
  normalizeDomain,
  parseNumberInput,
  snapValue,
  stepValue,
  valueToFraction,
} from './scale'

describe('valueToFraction / fractionToValue', () => {
  it('maps linearly and clamps', () => {
    expect(valueToFraction(50, [0, 100], 'linear')).toBe(0.5)
    expect(valueToFraction(-5, [0, 100], 'linear')).toBe(0)
    expect(valueToFraction(500, [0, 100], 'linear')).toBe(1)
    expect(fractionToValue(0.25, [0, 100], 'linear')).toBe(25)
  })

  it('maps decades evenly on a log scale', () => {
    expect(valueToFraction(1e7, [1e5, 1e9], 'log')).toBeCloseTo(0.5)
    expect(valueToFraction(1e6, [1e5, 1e9], 'log')).toBeCloseTo(0.25)
    expect(fractionToValue(0.75, [1e5, 1e9], 'log')).toBeCloseTo(1e8)
  })

  it('round-trips', () => {
    for (const f of [0, 0.1, 0.33, 0.9, 1]) {
      expect(valueToFraction(fractionToValue(f, [1e5, 1e9], 'log'), [1e5, 1e9], 'log')).toBeCloseTo(
        f,
      )
    }
  })

  it('handles degenerate and non-positive log domains', () => {
    expect(valueToFraction(3, [3, 3], 'linear')).toBe(0)
    expect(normalizeDomain([0, 1e6], 'log')).toEqual([1, 1e6])
    expect(normalizeDomain([10, 0], 'linear')).toEqual([0, 10])
  })
})

describe('snapValue / stepValue', () => {
  it('snaps to the step grid and clamps', () => {
    expect(snapValue(17.4, [0, 100], 'linear', 5)).toBe(15)
    expect(snapValue(0.1 + 0.2, [0, 1], 'linear', 0.1)).toBe(0.3)
    expect(snapValue(120, [0, 100], 'linear', 1)).toBe(100)
    expect(snapValue(1234567, [1e5, 1e9], 'log')).toBe(1230000)
  })

  it('steps linearly, 10x on page keys', () => {
    expect(stepValue(20, 'up', [0, 100], 'linear', 1)).toBe(21)
    expect(stepValue(20, 'pageDown', [0, 100], 'linear', 1)).toBe(10)
    expect(stepValue(99.5, 'up', [0, 100], 'linear', 1)).toBe(100)
    expect(stepValue(10, 'up', [10, 60], 'linear')).toBe(10.5)
  })

  it('steps by a share of the track on a log scale and always moves', () => {
    const up = stepValue(1e6, 'up', [1e5, 1e9], 'log')
    expect(up).toBeGreaterThan(1e6)
    expect(valueToFraction(up, [1e5, 1e9], 'log') - 0.25).toBeCloseTo(0.01, 2)
    expect(stepValue(1e6, 'pageDown', [1e5, 1e9], 'log')).toBeLessThan(7e5)
    expect(stepValue(1e9, 'up', [1e5, 1e9], 'log')).toBe(1e9)
  })
})

describe('formatRangeValue / parseNumberInput', () => {
  it('formats compactly on a log scale', () => {
    expect(formatRangeValue(1_200_000, 'log')).toBe('1.2M')
    expect(formatRangeValue(24.456, 'linear')).toBe('24.46')
  })

  it('parses typed numbers', () => {
    expect(parseNumberInput(' 25 ')).toBe(25)
    expect(parseNumberInput('1e6')).toBe(1e6)
    expect(parseNumberInput('1,000,000')).toBe(1e6)
    expect(parseNumberInput('')).toBeUndefined()
    expect(parseNumberInput('abc')).toBeNaN()
  })
})
