import { describe, expect, it } from 'vitest'
import {
  SHEEN_BAND,
  SHEEN_HOLD,
  SHEEN_MS,
  cubicBezier,
  easeStandard,
  frameGlow,
  sheenFront,
  sheenProgress,
  sheenWeight,
} from './sheen'

describe('cubicBezier', () => {
  it('is linear for the linear curve and fixed at the ends', () => {
    const linear = cubicBezier(0, 0, 1, 1)
    for (const x of [0, 0.25, 0.5, 0.9, 1]) expect(linear(x)).toBeCloseTo(x, 4)
    expect(easeStandard(0)).toBe(0)
    expect(easeStandard(1)).toBe(1)
  })

  it('matches --easing-standard: fast start, monotonic, slow end', () => {
    let prev = 0
    for (let i = 1; i <= 20; i++) {
      const v = easeStandard(i / 20)
      expect(v).toBeGreaterThanOrEqual(prev)
      prev = v
    }
    expect(easeStandard(0.5)).toBeGreaterThan(0.85)
  })
})

describe('sheen timing', () => {
  it('fits the budget: 500–650 ms', () => {
    expect(SHEEN_MS).toBeGreaterThanOrEqual(500)
    expect(SHEEN_MS).toBeLessThanOrEqual(650)
  })

  it('progress is clamped to 0–1', () => {
    expect(sheenProgress(100, 50)).toBe(0)
    expect(sheenProgress(100, 100 + SHEEN_MS / 2)).toBeCloseTo(0.5)
    expect(sheenProgress(100, 100 + SHEEN_MS * 3)).toBe(1)
  })

  it('the band enters left of the figure and leaves past its far edge', () => {
    expect(sheenFront(0)).toBeCloseTo(-SHEEN_BAND)
    expect(sheenFront(1)).toBeCloseTo(1 + SHEEN_BAND)
    expect(sheenFront(0.3)).toBeGreaterThan(sheenFront(0.1))
  })
})

describe('sheenWeight', () => {
  it('is 1 at the band, 0 ahead of it and the hold level behind it', () => {
    expect(sheenWeight(0.5, 0.5)).toBeCloseTo(1)
    expect(sheenWeight(0.5 + SHEEN_BAND, 0.5)).toBe(0)
    expect(sheenWeight(0.9, 0.2)).toBe(0)
    expect(sheenWeight(0.1, 0.8)).toBe(SHEEN_HOLD)
  })

  it('ends evenly lit, so the view transition captures no half band', () => {
    const end = sheenFront(1)
    for (const u of [0, 0.3, 0.7, 1]) expect(sheenWeight(u, end)).toBe(SHEEN_HOLD)
  })
})

describe('frameGlow', () => {
  it('rises, peaks and settles on a faint hold', () => {
    expect(frameGlow(0)).toBe(0)
    expect(frameGlow(0.18)).toBeCloseTo(1)
    expect(frameGlow(1)).toBeCloseTo(0.3)
  })
})
