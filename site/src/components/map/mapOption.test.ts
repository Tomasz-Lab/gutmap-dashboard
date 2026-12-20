import { describe, expect, it } from 'vitest'
import { readChartTheme } from '../charts/theme'
import { buildMapData, toCountMap } from './mapData'
import { GRATICULE_NAME, OUTLINE_NAME } from './frameGeo'
import { buildMapOption, MAP_PROJECTION, rampColor, readMapColors, tooltipHtml } from './mapOption'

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
    outline: { color: colors.accent, width: 2 },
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
  it('draws addable countries as empty land without a label, and keeps them off the domain', () => {
    const data = buildMapData({
      counts: toCountMap({ CIV: 10 }),
      selected: ['CIV'],
      scale: 'linear',
      areas: new Map([
        ['USA', 1000],
        ['CIV', 30],
      ]),
      outline: { color: colors.accent, width: 2 },
      addable: toCountMap({ USA: 1000 }),
    })
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const series = (
      buildMapOption({
        data,
        scale: 'linear',
        theme,
        colors,
        nameOf,
        total: 10,
        view: { zoom: 1 },
      }) as any
    ).series[0]
    const usa = series.data.find((d: { name: string }) => d.name === 'USA')
    const civ = series.data.find((d: { name: string }) => d.name === 'CIV')
    expect(usa.itemStyle.areaColor).toBe(theme.empty)
    expect(series.label.formatter({ data: usa })).toBe('')
    expect(series.label.formatter({ data: civ })).toBe('10')
    // The only coloured country spans the whole ramp alone: its fill is a ramp colour.
    expect(civ.itemStyle.areaColor).not.toBe(theme.empty)
  })

  it('tells what an addable country would add in the tooltip', () => {
    const html = tooltipHtml(
      {
        name: 'USA',
        data: {
          name: 'USA',
          value: NaN,
          count: 12,
          selected: false,
          addable: true,
          label: { show: false },
        },
      },
      nameOf,
      10,
    )
    expect(html).toMatch(/^<strong>United States<\/strong>/)
    expect(html).toContain('Click to add · ')
    expect(html).toContain('12</span> samples')
    expect(html).not.toContain('of selection')
  })

  it('offers to add an unselected country that would add 0 samples under a country filter', () => {
    // No datum: the country has no samples under the other filters (not in `addable`).
    expect(plain(tooltipHtml({ name: 'CIV', data: null }, nameOf, 10, 'Menlo', true))).toBe(
      'Côte d&#39;Ivoire &#60;b&#62;\nClick to add · 0 samples',
    )
    // A selected country keeps its count and share, even at 0.
    const selected = tooltipHtml(
      { name: 'USA', data: { count: 0, selected: true } as never },
      nameOf,
      10,
      'Menlo',
      true,
    )
    expect(plain(selected)).toBe('United States\n0 samples · 0% of selection\nSelected')
    // Without a country filter: the usual count and share.
    expect(plain(tooltipHtml({ name: 'CIV', data: null }, nameOf, 10))).toContain(
      '0 samples · 0% of selection',
    )
  })

  it('passes the country filter to the tooltip', () => {
    const base = { data: [], scale: 'log', theme, colors, nameOf, total: 10, view: { zoom: 1 } }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const tip = (o: any) => plain(o.tooltip.formatter({ name: 'CIV', data: null }) as string)
    expect(tip(buildMapOption({ ...base, scale: 'log', countryFilter: true }))).toContain(
      'Click to add · 0 samples',
    )
    expect(tip(buildMapOption({ ...base, scale: 'log' }))).toContain('0% of selection')
  })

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

  it('draws in the Natural Earth I projection (y down for ECharts) and inverts it', () => {
    const series = option('log').series[0]
    expect(series.projection).toBe(MAP_PROJECTION)
    const [x, y] = MAP_PROJECTION.project([30, 45])
    expect(y).toBeLessThan(0) // north is up on screen
    const [lon, lat] = MAP_PROJECTION.unproject([x!, y!])
    expect(lon).toBeCloseTo(30, 5)
    expect(lat).toBeCloseTo(45, 5)
  })

  it('draws the outline and the graticule first, inert', () => {
    const [outline, graticule] = option('log').series[0].data
    expect(outline).toMatchObject({ name: OUTLINE_NAME, silent: true, label: { show: false } })
    expect(graticule).toMatchObject({
      name: GRATICULE_NAME,
      silent: true,
      emphasis: { disabled: true },
      tooltip: { show: false },
      itemStyle: { borderColor: colors.borderSoft },
    })
  })

  it('colours countries along the ramp, with no visualMap', () => {
    const log = option('log')
    expect(log.visualMap).toBeUndefined()
    const byName = (o: typeof log, name: string) =>
      o.series[0].data.find((d: { name: string }) => d.name === name)
    // Log: 1,000 is the top of the domain [0, 3], 10 is a third of the way up.
    expect(byName(log, 'USA').itemStyle.areaColor).toBe(rampColor(colors.ramp, 1))
    expect(byName(log, 'CIV').itemStyle.areaColor).toBe(rampColor(colors.ramp, 1 / 3))
    const linear = option('linear')
    expect(byName(linear, 'CIV').itemStyle.areaColor).toBe(rampColor(colors.ramp, 9 / 999))
    // Labels pick the ink that reads on the fill.
    expect(['#ffffff', '#111111']).toContain(byName(log, 'USA').label.color)
  })

  it('uses the count domain it is given (shared with the legend)', () => {
    const data = buildMapData({
      counts: toCountMap({ CIV: 10 }),
      selected: [],
      scale: 'log',
      areas: new Map([['CIV', 30]]),
      outline: { color: colors.accent, width: 2 },
    })
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const o = buildMapOption({
      data,
      scale: 'log',
      theme,
      colors,
      nameOf,
      total: 110,
      view: { zoom: 1 },
      domainCounts: [10, 100],
    }) as any
    expect(o.series[0].data.at(-1).itemStyle.areaColor).toBe(rampColor(colors.ramp, 0.5))
  })

  it('prints counts only on countries with samples', () => {
    const fmt = option('log').series[0].label.formatter
    expect(fmt({ name: 'USA', data: { count: 1234 } })).toBe('1,234')
    expect(fmt({ name: 'EGY' })).toBe('')
  })
})

const plain = (html: string) => html.replace(/<br\/>/g, '\n').replace(/<[^>]+>/g, '')

describe('tooltipHtml', () => {
  it('shows country, count and share of the selection, escaping names', () => {
    const html = tooltipHtml({ name: 'CIV', data: null }, nameOf, 2000)
    expect(html).toContain('<strong>Côte d&#39;Ivoire &#60;b&#62;</strong>')
    expect(plain(html)).toBe('Côte d&#39;Ivoire &#60;b&#62;\n0 samples · 0% of selection')
    expect(plain(tooltipHtml({ name: 'USA', data: { count: 1 } as never }, nameOf, 4))).toContain(
      '1 sample · 25% of selection',
    )
  })

  it('sets the numbers in the mono font and marks selected countries', () => {
    const html = tooltipHtml(
      { name: 'USA', data: { count: 3, selected: true } as never },
      nameOf,
      4,
      'Menlo',
    )
    expect(html).toContain('<span style="font-family:Menlo">3</span>')
    expect(plain(html)).toBe('United States\n3 samples · 75% of selection\nSelected')
  })
})
