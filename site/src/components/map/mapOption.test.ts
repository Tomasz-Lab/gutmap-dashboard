import { describe, expect, it } from 'vitest'
import { readChartTheme } from '../charts/theme'
import { buildMapData, toCountMap } from './mapData'
import { buildMapOption, luminance, mapPalette, readMapColors, tooltipHtml } from './mapOption'

const theme = readChartTheme()
const colors = readMapColors()
const names: Record<string, string> = { USA: 'United States', CIV: "Côte d'Ivoire <b>" }
const nameOf = (iso3: string) => names[iso3] ?? iso3

function option(scale: 'log' | 'linear') {
  const data = buildMapData({
    counts: toCountMap({ USA: 1000, CIV: 10 }),
    selected: ['USA'],
    scale,
    areas: new Map([
      ['USA', 1000],
      ['CIV', 30],
    ]),
    outline: { color: colors.accent, width: 2.5 },
  })
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return buildMapOption({
    data,
    scale,
    theme,
    colors,
    nameOf,
    total: 2000,
    view: { zoom: 1 },
  }) as any
}

describe('buildMapOption', () => {
  it('builds a roamable ISO3-keyed map series with the empty colour for 0-sample countries', () => {
    const series = option('log').series[0]
    expect(series).toMatchObject({
      type: 'map',
      nameProperty: 'iso3',
      roam: true,
      selectedMode: false,
      zoom: 1,
      itemStyle: { areaColor: theme.empty },
      labelLayout: { hideOverlap: true },
    })
    expect(series.center).toBeUndefined()
    expect(series.data.find((d: { name: string }) => d.name === 'USA').itemStyle.borderColor).toBe(
      colors.accent,
    )
  })

  it('shows a log colour bar with readable labels, or a linear one', () => {
    const log = option('log').visualMap
    expect(log).toMatchObject({ type: 'continuous', min: 0, max: 3, text: ['1K', '1'] })
    // No hover-indicator label: it would duplicate the end labels (e.g. the max at the top).
    expect(log.formatter(3)).toBe('')
    const linear = option('linear').visualMap
    expect(linear).toMatchObject({ min: 1, max: 1000, text: ['1K', '1'] })
  })

  it('prints counts only on countries with samples', () => {
    const fmt = option('log').series[0].label.formatter
    expect(fmt({ name: 'USA', data: { count: 1234 } })).toBe('1,234')
    expect(fmt({ name: 'EGY' })).toBe('')
  })
})

describe('tooltipHtml', () => {
  it('shows country, count and share of the selection, escaping names', () => {
    expect(tooltipHtml({ name: 'CIV', data: null }, nameOf, 2000)).toBe(
      '<strong>Côte d&#39;Ivoire &#60;b&#62;</strong><br/>0 samples · 0% of selection',
    )
    expect(tooltipHtml({ name: 'USA', data: { count: 1 } as never }, nameOf, 4)).toContain(
      '1 sample · 25% of selection',
    )
  })
})

describe('mapPalette', () => {
  it('puts the high end on the colour that contrasts most with the background', () => {
    expect(luminance('#ffffff')).toBeCloseTo(1)
    expect(luminance('#000000')).toBe(0)
    const light = mapPalette({ ...theme, empty: '#e6e8eb' })
    const dark = mapPalette({ ...theme, empty: '#2a2f37' })
    expect(light.at(-1)).toBe(theme.sequential[0]) // dark purple = most samples on light
    expect(dark.at(-1)).toBe(theme.sequential.at(-1)) // yellow = most samples on dark
  })
})
