import { describe, expect, it } from 'vitest'
import { readTokens } from '../../test/tokens'
import { categoryOfGroup, HEALTH_CATEGORIES } from '../../features/landing/atlas/palette'
import {
  contrastRatio,
  HEALTH_GROUP_CATEGORY,
  LABEL_DARK,
  LABEL_LIGHT,
  labelColorOn,
  readChartTheme,
} from './theme'

describe('chart theme (ADR 0014 §4)', () => {
  it('colours health groups as the landing atlas does', () => {
    const { dark } = readTokens()
    for (const [group, index] of Object.entries(HEALTH_GROUP_CATEGORY)) {
      const landing = HEALTH_CATEGORIES[categoryOfGroup(group)]!.color
      expect(dark.get(`--chart-cat-${index + 1}`), group).toBe(landing)
    }
  })

  it('outlines categorical bars on paper only', () => {
    expect(readChartTheme().outline).toBeNull()
    document.documentElement.setAttribute('data-theme', 'paper')
    try {
      expect(readChartTheme().outline).not.toBeNull()
    } finally {
      document.documentElement.removeAttribute('data-theme')
    }
  })
})

describe('contrastRatio', () => {
  it('matches the WCAG formula', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21)
    expect(contrastRatio('#ffffff', '#ffffff')).toBeCloseTo(1)
    expect(contrastRatio('#767676', '#ffffff')).toBeCloseTo(4.54, 1)
  })

  it('returns 1 for colours it cannot parse', () => {
    expect(contrastRatio('red', '#ffffff')).toBe(1)
  })
})

describe('labelColorOn', () => {
  it('puts white on dark fills and near-black on light fills', () => {
    expect(labelColorOn('#0072b2')).toBe(LABEL_LIGHT)
    expect(labelColorOn('#e69f00')).toBe(LABEL_DARK)
    expect(labelColorOn('#f0e442')).toBe(LABEL_DARK)
  })

  it('reaches AA (4.5:1) on every categorical and unknown colour', () => {
    const { dark, paper } = readTokens()
    for (const tokens of [dark, paper]) {
      for (const name of [...tokens.keys()].filter((n) => /^--chart-(cat-\d|unknown)$/.test(n))) {
        const fill = tokens.get(name)!
        expect(contrastRatio(labelColorOn(fill), fill), name).toBeGreaterThanOrEqual(4.5)
      }
    }
  })
})

describe('design tokens (WCAG AA, ADR 0014)', () => {
  const { dark, paper, paperNames } = readTokens()
  const themes = [
    ['dark', dark],
    ['paper', paper],
  ] as const
  const surfaces = [
    '--color-bg',
    '--color-surface',
    '--color-surface-raised',
    '--color-surface-sunken',
  ]
  const expectRatio = (tokens: Map<string, string>, fg: string, bg: string, min: number) => {
    expect(tokens.get(fg), fg).toBeDefined()
    expect(tokens.get(bg), bg).toBeDefined()
    expect(
      contrastRatio(tokens.get(fg)!, tokens.get(bg)!),
      `${fg} on ${bg}`,
    ).toBeGreaterThanOrEqual(min)
  }

  it('the paper block only overrides tokens the dark block declares', () => {
    for (const name of paperNames) expect(dark.has(name), name).toBe(true)
  })

  it.each(themes)('text colours reach 4.5:1 on every surface (%s)', (_, tokens) => {
    for (const fg of [
      '--color-text',
      '--color-text-muted',
      '--color-text-subtle',
      '--color-accent',
    ]) {
      for (const bg of surfaces) expectRatio(tokens, fg, bg, 4.5)
    }
    for (const bg of ['--color-bg', '--color-surface', '--color-surface-raised']) {
      expectRatio(tokens, '--color-danger', bg, 4.5)
    }
    for (const fg of ['--color-text-subtle', '--color-accent', '--color-danger']) {
      expectRatio(tokens, fg, '--color-accent-soft', 4.5)
    }
    expectRatio(tokens, '--color-danger', '--color-surface-sunken', 4.5)
    expectRatio(tokens, '--color-accent-contrast', '--color-accent', 4.5)
    expectRatio(tokens, '--color-primary-contrast', '--color-primary', 4.5)
    expectRatio(tokens, '--color-primary-contrast', '--color-primary-hover', 4.5)
  })

  it.each(themes)('controls, focus and chart marks reach 3:1 (%s)', (_, tokens) => {
    for (const bg of [...surfaces, '--color-accent-soft']) {
      expectRatio(tokens, '--color-border-strong', bg, 3)
    }
    for (const bg of ['--color-bg', '--color-surface']) {
      expectRatio(tokens, '--color-primary', bg, 3)
      expectRatio(tokens, '--color-focus', bg, 3)
    }
    for (const fg of [
      '--chart-axis',
      '--chart-ink',
      '--chart-unknown',
      '--chart-map-low',
      '--chart-map-high',
    ]) {
      expectRatio(tokens, fg, '--color-surface', 3)
    }
  })

  it('resolves the per-theme map ramp from viridis', () => {
    expect([dark.get('--chart-map-low'), dark.get('--chart-map-high')]).toEqual([
      '#2c728e',
      '#fde725',
    ])
    expect([paper.get('--chart-map-low'), paper.get('--chart-map-high')]).toEqual([
      '#21918c',
      '#440154',
    ])
  })
})
