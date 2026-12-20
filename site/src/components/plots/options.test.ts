// @vitest-environment node
import { describe, expect, it } from 'vitest'
import type { ChartTheme } from '../charts'
import { BMI_REFERENCE_LINES, type CategoryItem, type HistogramBin } from './adapters'
import {
  binPosition,
  binValue,
  buildCategoryBarsOption,
  buildHistogramOption,
  buildStackedShareOption,
  categoryBarsHeight,
  categoryColors,
  histogramTicks,
  niceMax,
  shareColors,
} from './options'

const theme: ChartTheme = {
  categorical: ['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7'],
  sequential: [],
  unknown: 'grey',
  empty: 'empty',
  axis: 'axis',
  grid: 'grid',
  text: 'text',
  fontFamily: 'sans',
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any

const bmiBins: HistogramBin[] = Array.from({ length: 15 }, (_, i) => ({
  start: 10 + i * 2,
  end: 12 + i * 2,
  count: i * 3,
}))

describe('niceMax', () => {
  it('rounds up to a nice integer multiple of 4 ticks', () => {
    expect(niceMax(0)).toBe(4)
    expect(niceMax(1)).toBe(4)
    expect(niceMax(37)).toBe(40)
    expect(niceMax(41)).toBe(80)
    expect(niceMax(1234)).toBe(2000)
    for (const v of [3, 17, 99, 101, 5555]) {
      const m = niceMax(v)
      expect(m).toBeGreaterThanOrEqual(v)
      expect(Number.isInteger(m / 4)).toBe(true)
    }
  })
})

describe('binPosition', () => {
  it('interpolates inside linear bins', () => {
    expect(binPosition(bmiBins, 18.5)).toBeCloseTo(4.25)
    expect(binPosition(bmiBins, 25)).toBeCloseTo(7.5)
    expect(binPosition(bmiBins, 100)).toBeNull()
  })

  it('interpolates in log space for log bins', () => {
    const bins = [
      { start: 1, end: 10, count: 0 },
      { start: 10, end: 100, count: 0 },
    ]
    expect(binPosition(bins, 1000, 'log')).toBeNull()
    expect(binPosition(bins, Math.sqrt(10) * 10, 'log')).toBeCloseTo(1.5)
  })
})

describe('binValue and histogramTicks', () => {
  it('inverts binPosition', () => {
    expect(binValue(bmiBins, 4.25)).toBeCloseTo(18.5)
    const log = [{ start: 1e5, end: 1e6, count: 0 }]
    expect(binValue(log, 0.5, 'log')).toBeCloseTo(Math.sqrt(10) * 1e5)
  })

  it('puts linear ticks on round values inside the range', () => {
    expect(histogramTicks(bmiBins)).toEqual([10, 20, 30, 40])
    const age = Array.from({ length: 18 }, (_, i) => ({ start: i * 5, end: i * 5 + 5, count: 0 }))
    expect(histogramTicks(age)).toEqual([0, 20, 40, 60, 80])
  })

  it('puts log ticks on powers of ten', () => {
    const bins = Array.from({ length: 30 }, (_, i) => ({
      start: 10 ** (4 + i * 0.1),
      end: 10 ** (4 + (i + 1) * 0.1),
      count: 0,
    }))
    expect(histogramTicks(bins, 'log').map((v) => Math.round(Math.log10(v)))).toEqual([4, 5, 6, 7])
    const narrow = [{ start: 2e5, end: 5e6, count: 0 }]
    expect(histogramTicks(narrow, 'log')).toEqual([3e5, 1e6, 3e6])
  })
})

describe('buildHistogramOption', () => {
  const option = buildHistogramOption(
    { bins: bmiBins, unknownCount: 7, xLabel: 'BMI', referenceLines: BMI_REFERENCE_LINES },
    theme,
  ) as Any

  it('adds a gap and a grey unknown bar after the bins', () => {
    const data = option.series[0].data
    expect(option.xAxis[0].data).toHaveLength(bmiBins.length + 2)
    expect(option.xAxis[0].data.at(-1)).toBe('Unknown')
    expect(data.at(-2).value).toBeNull()
    expect(data.at(-1)).toEqual({ value: 7, itemStyle: { color: 'grey' } })
    expect(data[0].itemStyle.color).toBe('c1')
  })

  it('keeps the unknown bar at 0', () => {
    const o = buildHistogramOption({ bins: bmiBins, unknownCount: 0, xLabel: 'x' }, theme) as Any
    expect(o.series[0].data.at(-1).value).toBe(0)
  })

  it('places the BMI reference lines on the hidden index axis', () => {
    const lines = option.series[1].markLine.data
    expect(option.series[1].xAxisIndex).toBe(1)
    expect(option.xAxis[1].max).toBe(bmiBins.length + 2)
    expect(lines.map((l: Any) => l.name)).toEqual(['18.5\nnormal', '25\noverweight', '30\nobese'])
    expect(lines[0].xAxis).toBeCloseTo(4.25)
  })

  it('draws reference-line labels above the plot and leaves room for them', () => {
    expect(option.series[1].markLine.label.position).toBe('end')
    const plain = buildHistogramOption(
      { bins: bmiBins, unknownCount: 0, xLabel: 'x' },
      theme,
    ) as Any
    expect(option.grid.top).toBeGreaterThan(plain.grid.top + 20)
  })

  it('scales the y axis to the largest bar including unknown', () => {
    expect(option.yAxis.max).toBeGreaterThanOrEqual(42)
    const o = buildHistogramOption({ bins: [], unknownCount: 90, xLabel: 'x' }, theme) as Any
    expect(o.yAxis.max).toBeGreaterThanOrEqual(90)
  })

  it('labels ticks at true bin-edge values', () => {
    const ticks = option.xAxis[1].axisLabel.customValues
    expect(ticks.map((t: number) => option.xAxis[1].axisLabel.formatter(t))).toEqual([
      '10',
      '20',
      '30',
      '40',
    ])
    expect(option.xAxis[0].axisLabel.formatter('', bmiBins.length + 1)).toBe('Unknown')
    expect(option.xAxis[0].axisLabel.formatter('', 0)).toBe('')
  })

  it('labels log bins compactly and escapes tooltips', () => {
    const bins = [{ start: 1e5, end: 1e6, count: 3 }]
    const o = buildHistogramOption(
      { bins, unknownCount: 1, xLabel: '<Reads>', scale: 'log' },
      theme,
    ) as Any
    expect(o.xAxis[0].data[0]).toBe('100K\u20131M')
    expect(o.tooltip.formatter({ dataIndex: 0, value: 3 })).toBe(
      '&lt;Reads&gt; 100K\u20131M: 3 (75%)',
    )
    expect(o.tooltip.formatter({ dataIndex: 2, value: 1 })).toBe('Unknown: 1 (25%)')
  })
})

describe('category bars', () => {
  const items: CategoryItem[] = [
    { label: 'obesity', count: 30, group: 'metabolic' },
    { label: 'healthy', count: 20, group: 'healthy' },
    { label: 'other', count: 5 },
    { label: 'unknown', count: 3, group: 'unknown' },
  ]
  const groups = [
    { id: 'healthy', label: 'Healthy' },
    { id: 'metabolic', label: 'Metabolic' },
    { id: 'unknown', label: 'Unknown' },
  ]

  it('uses one colour by default and neutral colours for other and unknown', () => {
    expect(categoryColors(items, theme).colors).toEqual(['c1', 'c1', 'text', 'grey'])
  })

  it('colours by group in vocabulary order with a legend of present groups', () => {
    const { colors, legend } = categoryColors(items, theme, groups)
    expect(colors).toEqual(['c2', 'c1', 'text', 'grey'])
    expect(legend.map((g) => g.group)).toEqual(['healthy', 'metabolic'])
  })

  it('does not reuse palette colours past seven groups', () => {
    const many = Array.from({ length: 9 }, (_, i) => ({ id: `g${i}`, label: `G${i}` }))
    const { colors } = categoryColors([{ label: 'x', count: 1, group: 'g8' }], theme, many)
    expect(colors).toEqual(['axis'])
  })

  it('builds inverse horizontal bars with count labels', () => {
    const o = buildCategoryBarsOption({ items, colors: ['a', 'b', 'c', 'd'] }, theme) as Any
    expect(o.yAxis.inverse).toBe(true)
    expect(o.yAxis.data).toEqual(['Obesity', 'Healthy', 'Other', 'Unknown'])
    expect(o.series[0].label.formatter({ value: 1234 })).toBe('1,234')
    expect(o.series[0].data.map((d: Any) => d.value)).toEqual([30, 20, 5, 3])
  })

  it('keeps custom labels verbatim (study names)', () => {
    const o = buildCategoryBarsOption(
      { items: [{ label: 'Smith_2020 (PRJ1)', count: 1 }], colors: ['a'], formatLabel: (l) => l },
      theme,
    ) as Any
    expect(o.yAxis.data).toEqual(['Smith_2020 (PRJ1)'])
  })

  it('grows with the number of bars', () => {
    expect(categoryBarsHeight(17)).toBeGreaterThan(categoryBarsHeight(3))
  })
})

describe('stacked share', () => {
  const items: CategoryItem[] = [
    { label: 'female', count: 60 },
    { label: 'male', count: 30 },
    { label: 'unknown', count: 10 },
  ]

  it('stacks percentages to 100 with unknown grey', () => {
    const o = buildStackedShareOption(items, theme) as Any
    const total = o.series.reduce((a: number, s: Any) => a + s.data[0], 0)
    expect(total).toBeCloseTo(100)
    expect(o.series.every((s: Any) => s.stack === 'share')).toBe(true)
    expect(shareColors(items, theme)).toEqual(['c1', 'c2', 'grey'])
    expect(o.legend.formatter('Female')).toBe('Female  60 (60%)')
  })

  it('does not divide by zero', () => {
    const o = buildStackedShareOption([{ label: 'unknown', count: 0 }], theme) as Any
    expect(o.series[0].data[0]).toBe(0)
  })
})
