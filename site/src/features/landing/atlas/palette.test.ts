import { describe, expect, it } from 'vitest'
import { readTokens } from '../../../test/tokens'
import { BG, HEALTH_CATEGORIES, INK, SUBTLE, VIRIDIS } from './palette'

// The canvas needs raw hex; these must stay equal to the dark tokens (ADR 0014).
describe('atlas palette', () => {
  const { dark } = readTokens()

  it('matches the dark ground, ink and subtle tokens', () => {
    expect(BG).toBe(dark.get('--color-bg'))
    expect(INK).toBe(dark.get('--color-text'))
    expect(SUBTLE).toBe(dark.get('--color-text-subtle'))
  })

  it('uses viridis steps 3-9 of the sequential tokens', () => {
    expect(VIRIDIS).toEqual([3, 4, 5, 6, 7, 8, 9].map((i) => dark.get(`--chart-seq-${i}`)))
  })

  it('uses Okabe-Ito categorical tokens and the unknown token for health categories', () => {
    const categorical = new Set([1, 2, 3, 4, 5, 6, 7].map((i) => dark.get(`--chart-cat-${i}`)))
    const colors = HEALTH_CATEGORIES.map((c) => c.color)
    for (const color of colors.slice(0, -1)) expect(categorical.has(color), color).toBe(true)
    expect(colors.at(-1)).toBe(dark.get('--chart-unknown'))
  })
})
