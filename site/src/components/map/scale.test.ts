import { describe, expect, it } from 'vitest'
import { formatScaleLabel, fromScaleValue, scaleDomain, toScaleValue } from './scale'

describe('map colour scale', () => {
  it('uses log10 of the count on the log scale and the count on the linear scale', () => {
    expect(toScaleValue(1000, 'log')).toBeCloseTo(3)
    expect(toScaleValue(1, 'log')).toBe(0)
    expect(toScaleValue(42, 'linear')).toBe(42)
    expect(fromScaleValue(toScaleValue(250, 'log'), 'log')).toBeCloseTo(250)
  })

  it('spans 1 sample to the largest count', () => {
    expect(scaleDomain([5, 18_234, 70], 'linear')).toEqual([1, 18_234])
    const [min, max] = scaleDomain([5, 10_000], 'log')
    expect(min).toBe(0)
    expect(max).toBeCloseTo(4)
  })

  it('never collapses to a single point', () => {
    expect(scaleDomain([1, 1], 'log')).toEqual([0, 1])
    expect(scaleDomain([], 'linear')).toEqual([1, 2])
    expect(scaleDomain([1], 'linear')).toEqual([1, 2])
  })

  it('formats legend labels as readable counts, not log values', () => {
    expect(formatScaleLabel(0, 'log')).toBe('1')
    expect(formatScaleLabel(Math.log10(18_234), 'log')).toBe('18.2K')
    expect(formatScaleLabel(Math.log10(250), 'log')).toBe('250')
    expect(formatScaleLabel(2.5, 'linear')).toBe('2.5')
    expect(formatScaleLabel(1_500_000, 'linear')).toBe('1.5M')
  })
})
