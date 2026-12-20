import { describe, expect, it } from 'vitest'
import { rampColor } from './mapOption'
import { rampGradient, rampStops, readMapRamp } from './ramp'

const VIRIDIS = [
  '#440154',
  '#472d7b',
  '#3b528b',
  '#2c728e',
  '#21918c',
  '#28ae80',
  '#5ec962',
  '#addc30',
  '#fde725',
]

describe('map ramp', () => {
  it('takes the viridis steps between the low and high tokens (dark: 4 → 9)', () => {
    expect(rampStops('#2c728e', '#FDE725', VIRIDIS)).toEqual(VIRIDIS.slice(3))
  })

  it('reverses them when high comes first (paper: 5 → 1)', () => {
    expect(rampStops('#21918c', '#440154', VIRIDIS)).toEqual(VIRIDIS.slice(0, 5).reverse())
  })

  it('falls back to the two ends for colours off the scale', () => {
    expect(rampStops('#000000', '#ffffff', VIRIDIS)).toEqual(['#000000', '#ffffff'])
  })

  it('reads the dark ramp when no tokens are loaded', () => {
    expect(readMapRamp()).toEqual(VIRIDIS.slice(3))
  })

  it('interpolates between stops and clamps to the ends', () => {
    const stops = ['#000000', '#ffffff']
    expect(rampColor(stops, 0)).toBe('#000000')
    expect(rampColor(stops, 1)).toBe('#ffffff')
    expect(rampColor(stops, 0.5)).toBe('#808080')
    expect(rampColor(stops, -1)).toBe('#000000')
    expect(rampColor(stops, 2)).toBe('#ffffff')
    expect(rampColor(stops, NaN)).toBe('#000000')
    expect(rampColor(VIRIDIS, 0.5)).toBe('#21918c')
  })

  it('gives the legend the same stops as a CSS gradient', () => {
    expect(rampGradient(['#000000', '#ffffff'])).toBe('linear-gradient(90deg, #000000, #ffffff)')
  })
})
