import { describe, expect, it } from 'vitest'
import { formatTickLabel, fromScaleValue, scaleDomain, scaleTicks, toScaleValue } from './scale'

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
    expect(formatTickLabel(1)).toBe('1')
    expect(formatTickLabel(1000)).toBe('1,000')
    expect(formatTickLabel(25_000)).toBe('25,000')
    expect(formatTickLabel(150_000)).toBe('150K')
    expect(formatTickLabel(1_500_000)).toBe('1.5M')
  })

  it('puts log ticks at powers of ten along the ramp', () => {
    const ticks = scaleTicks(scaleDomain([1077, 3], 'log'), 'log')
    expect(ticks.map((t) => t.label)).toEqual(['1', '10', '100', '1,000'])
    expect(ticks[0]!.at).toBe(0)
    expect(ticks[3]!.at).toBeCloseTo((3 / Math.log10(1077)) * 100)
    // A tiny domain still has its ends.
    expect(scaleTicks(scaleDomain([1], 'log'), 'log').map((t) => t.label)).toEqual(['1', '10'])
  })

  it('keeps at most five log ticks', () => {
    const ticks = scaleTicks(scaleDomain([5_000_000], 'log'), 'log')
    expect(ticks.map((t) => t.label)).toEqual(['1', '100', '10,000', '1M'])
  })

  it('puts linear ticks at 1 and nice multiples', () => {
    const ticks = scaleTicks(scaleDomain([1077], 'linear'), 'linear')
    expect(ticks.map((t) => t.label)).toEqual(['1', '500', '1,000'])
    expect(ticks.every((t) => t.at >= 0 && t.at <= 100)).toBe(true)
    expect(scaleTicks(scaleDomain([2], 'linear'), 'linear').map((t) => t.label)).toEqual(['1', '2'])
  })
})
