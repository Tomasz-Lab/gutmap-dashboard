/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { contrastRatio, LABEL_DARK, LABEL_LIGHT, labelColorOn } from './theme'

/** `--name: #rrggbb` pairs of the light (`:root`) and dark (media query) blocks. */
function readTokens(): { light: Map<string, string>; dark: Map<string, string> } {
  // Read from disk: Vitest replaces imported CSS (also `?raw`) with an empty module.
  const tokensCss = readFileSync(`${import.meta.dirname}/../../styles/tokens.css`, 'utf8')
  const darkStart = tokensCss.indexOf('@media (prefers-color-scheme: dark)')
  const parse = (css: string) =>
    new Map([...css.matchAll(/(--[\w-]+):\s*(#[0-9a-f]{6})\b/gi)].map((m) => [m[1]!, m[2]!]))
  const light = parse(tokensCss.slice(0, darkStart))
  const dark = new Map([...light, ...parse(tokensCss.slice(darkStart))])
  return { light, dark }
}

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
    const { light, dark } = readTokens()
    for (const tokens of [light, dark]) {
      for (const name of [...tokens.keys()].filter((n) => /^--chart-(cat-\d|unknown)$/.test(n))) {
        const fill = tokens.get(name)!
        expect(contrastRatio(labelColorOn(fill), fill), name).toBeGreaterThanOrEqual(4.5)
      }
    }
  })
})

describe('design tokens (WCAG AA)', () => {
  const surfaces = [
    '--color-bg',
    '--color-surface',
    '--color-surface-sunken',
    '--color-accent-soft',
  ]
  const { light, dark } = readTokens()

  it.each([
    ['light', light],
    ['dark', dark],
  ])('text colours reach 4.5:1 on every surface (%s)', (_, tokens) => {
    for (const fg of [
      '--color-text',
      '--color-text-muted',
      '--color-text-subtle',
      '--color-accent',
      '--color-danger',
    ]) {
      for (const bg of surfaces) {
        expect(
          contrastRatio(tokens.get(fg)!, tokens.get(bg)!),
          `${fg} on ${bg}`,
        ).toBeGreaterThanOrEqual(4.5)
      }
    }
    expect(
      contrastRatio(tokens.get('--color-accent-contrast')!, tokens.get('--color-accent')!),
    ).toBeGreaterThanOrEqual(4.5)
  })

  it.each([
    ['light', light],
    ['dark', dark],
  ])('control borders and focus rings reach 3:1 on the surface (%s)', (_, tokens) => {
    for (const fg of ['--color-border-strong', '--color-focus', '--chart-unknown']) {
      expect(
        contrastRatio(tokens.get(fg)!, tokens.get('--color-surface')!),
        fg,
      ).toBeGreaterThanOrEqual(3)
    }
  })
})
