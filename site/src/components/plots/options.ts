// Pure ECharts option builders for the plot components (tested without a canvas).
import { OTHER, UNKNOWN } from '../../engine'
import type { ChartTheme, EChartsOption } from '../charts'
import { labelColorOn } from '../charts/theme'
import type { CategoryItem, HistogramBin, ReferenceLine } from './adapters'
import {
  escapeHtml,
  formatCategory,
  formatCompact,
  formatCount,
  formatNumber,
  formatShare,
} from './format'

const FONT_SIZE = 11
/** Reference-line labels: two lines of text above the plot area. */
const REF_LABEL_LINE = 12
const REF_LABEL_HEIGHT = 2 * REF_LABEL_LINE + 4

/** Smallest "nice" integer axis maximum (`ticks` steps of 1/2/2.5/5 × 10^k) that is ≥ `value`. */
export function niceMax(value: number, ticks = 4): number {
  if (!(value > 0)) return ticks
  const raw = value / ticks
  const magnitude = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10]
    .map((m) => m * magnitude)
    .find((s) => s >= raw && Number.isInteger(s) && s >= 1)
  return (step ?? Math.max(1, Math.ceil(raw))) * ticks
}

/**
 * Position of `value` on the bin-index axis (bin i spans [i, i+1]), or `null` outside the bins.
 * Works for linear and log bins: interpolates in the bin's own scale.
 */
export function binPosition(
  bins: readonly HistogramBin[],
  value: number,
  scale: 'linear' | 'log' = 'linear',
): number | null {
  const f = scale === 'log' ? Math.log10 : (x: number) => x
  for (let i = 0; i < bins.length; i++) {
    const { start, end } = bins[i]!
    if (value >= start && value <= end && end > start) {
      return i + (f(value) - f(start)) / (f(end) - f(start))
    }
  }
  return null
}

export interface HistogramOptionInput {
  bins: readonly HistogramBin[]
  unknownCount: number
  xLabel: string
  scale?: 'linear' | 'log'
  referenceLines?: readonly ReferenceLine[]
  formatX?: (value: number) => string
}

/** Label for a bin range, e.g. `25–30` (linear) or `1.2M–1.6M` (log). */
export function binLabel(bin: HistogramBin, format: (v: number) => string): string {
  return `${format(bin.start)}\u2013${format(bin.end)}`
}

/** Value at a position on the bin-index axis (inverse of `binPosition`). */
export function binValue(
  bins: readonly HistogramBin[],
  position: number,
  scale: 'linear' | 'log' = 'linear',
): number {
  if (bins.length === 0) return NaN
  const i = Math.min(bins.length - 1, Math.max(0, Math.floor(position)))
  const { start, end } = bins[i]!
  const t = position - i
  return scale === 'log'
    ? 10 ** (Math.log10(start) + t * Math.log10(end / start))
    : start + t * (end - start)
}

/**
 * Round axis tick values inside the bins' range: multiples of a 1/2/5 step (about `target`
 * ticks) for linear bins; powers of ten (plus 3×10^k when there are few) for log bins.
 */
export function histogramTicks(
  bins: readonly HistogramBin[],
  scale: 'linear' | 'log' = 'linear',
  target = 5,
): number[] {
  if (bins.length === 0) return []
  const lo = bins[0]!.start
  const hi = bins.at(-1)!.end
  const eps = (hi - lo) * 1e-9
  if (scale === 'log') {
    const decades: number[] = []
    for (let k = Math.ceil(Math.log10(lo) - 1e-9); 10 ** k <= hi * (1 + 1e-9); k++)
      decades.push(10 ** k)
    if (decades.length >= 3) return decades
    const withThrees: number[] = []
    for (let k = Math.floor(Math.log10(lo)); 10 ** k <= hi; k++)
      withThrees.push(10 ** k, 3 * 10 ** k)
    return withThrees.filter((v) => v >= lo * (1 - 1e-9) && v <= hi * (1 + 1e-9))
  }
  const raw = (hi - lo) / target
  const magnitude = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 5, 10].map((m) => m * magnitude).find((x) => x >= raw) ?? raw
  const ticks: number[] = []
  for (let v = Math.ceil((lo - eps) / step) * step; v <= hi + eps; v += step) {
    ticks.push(Math.round(v / step) * step + 0)
  }
  return ticks
}

/**
 * Histogram: one category per bin, an empty gap category, then a grey `Unknown` bar. A second
 * value axis over the category indices (bin i spans [i, i+1]) carries the tick labels at true
 * bin-edge values and the reference lines at exact fractional positions, so lines at
 * 18.5/25/30 land correctly inside 2-unit bins and log bins get ticks at powers of ten.
 */
export function buildHistogramOption(
  input: HistogramOptionInput,
  theme: ChartTheme,
): EChartsOption {
  const { bins, unknownCount, xLabel, scale = 'linear', referenceLines = [] } = input
  const formatX = input.formatX ?? (scale === 'log' ? formatCompact : formatNumber)
  const categories = [...bins.map((b) => binLabel(b, formatX)), '', 'Unknown']
  const known = bins.map((b) => b.count)
  const max = niceMax(Math.max(unknownCount, ...known, 0))
  const binColor = theme.categorical[0]
  const data = [
    ...known.map((value) => ({ value, itemStyle: { color: binColor } })),
    { value: null },
    { value: unknownCount, itemStyle: { color: theme.unknown } },
  ]
  const unknownIndex = categories.length - 1
  const lines = referenceLines
    .map((line) => ({ line, x: binPosition(bins, line.value, scale) }))
    .filter((d): d is { line: ReferenceLine; x: number } => d.x != null)
  const ticks = histogramTicks(bins, scale)
    .map((v) => binPosition(bins, v, scale))
    .filter((x): x is number => x != null)
  const total = known.reduce((a, b) => a + b, 0) + unknownCount
  const axisText = { color: theme.text, fontSize: FONT_SIZE }

  return {
    animationDuration: 200,
    textStyle: { fontFamily: theme.fontFamily, color: theme.text, fontSize: FONT_SIZE },
    grid: {
      left: 4,
      right: 8,
      // Room above the plot for the two-line reference-line labels (value, then name).
      top: lines.length > 0 ? 12 + REF_LABEL_HEIGHT : 12,
      bottom: 4,
      outerBoundsMode: 'same',
      outerBoundsContain: 'all',
    },
    tooltip: {
      trigger: 'item',
      confine: true,
      formatter: (p: unknown) => {
        const { dataIndex, value } = p as { dataIndex: number; value: number }
        const share = formatShare(value, total)
        if (dataIndex === unknownIndex) return `Unknown: ${formatCount(value)} (${share})`
        const bin = bins[dataIndex]
        if (!bin) return ''
        return `${escapeHtml(xLabel)} ${binLabel(bin, formatX)}: ${formatCount(value)} (${share})`
      },
    },
    xAxis: [
      {
        // Bars; only the "Unknown" category is labelled here.
        type: 'category',
        data: categories,
        axisTick: { show: false },
        axisLine: { lineStyle: { color: theme.axis } },
        axisLabel: {
          ...axisText,
          interval: 0,
          formatter: (_: string, index: number) => (index === unknownIndex ? 'Unknown' : ''),
        },
      },
      {
        // Bin-index axis: tick labels at true values and reference lines.
        type: 'value',
        position: 'bottom',
        min: 0,
        max: categories.length,
        name: xLabel,
        nameLocation: 'middle',
        nameGap: 28,
        nameTextStyle: axisText,
        axisLine: { show: false },
        splitLine: { show: false },
        axisTick: { show: true, customValues: ticks, lineStyle: { color: theme.axis } },
        axisLabel: {
          ...axisText,
          customValues: ticks,
          formatter: (v: number) => formatX(binValue(bins, v, scale)),
        },
      },
    ],
    yAxis: {
      type: 'value',
      min: 0,
      max,
      interval: max / 4,
      axisLabel: { ...axisText, formatter: formatCompact },
      splitLine: { lineStyle: { color: theme.grid } },
    },
    series: [
      {
        type: 'bar',
        name: xLabel,
        data,
        barCategoryGap: '8%',
        emphasis: { focus: 'none' },
      },
      {
        type: 'bar',
        name: 'reference',
        xAxisIndex: 1,
        data: [],
        silent: true,
        markLine: {
          silent: true,
          symbol: 'none',
          animation: false,
          lineStyle: { color: theme.text, type: 'dashed', width: 1, opacity: 0.7 },
          label: {
            // Horizontal, above the plot: rotated labels inside it were clipped at the top.
            position: 'end',
            distance: 2,
            color: theme.text,
            fontSize: FONT_SIZE - 1,
            lineHeight: REF_LABEL_LINE,
            align: 'center',
            formatter: (p: unknown) => (p as { name: string }).name,
          },
          data: lines.map(({ line, x }) => ({
            name: `${formatNumber(line.value)}\n${line.label}`,
            xAxis: x,
          })),
        },
      },
    ],
  }
}

export interface CategoryColors {
  /** Bar colour per item (same order as `items`). */
  colors: string[]
  /** Legend entries (group → colour), empty when not coloured by group. */
  legend: { group: string; label: string; color: string }[]
}

/**
 * Colours for category bars: one accent colour by default; with `groups`, a stable palette
 * colour per group (in vocabulary order). Groups past the 7 colour-blind-safe colours, `other`
 * and `unknown` use neutral colours rather than reusing palette colours.
 */
export function categoryColors(
  items: readonly CategoryItem[],
  theme: ChartTheme,
  groups?: readonly { id: string; label: string }[],
): CategoryColors {
  const groupColor = new Map<string, string>()
  const palette = theme.categorical
  groups
    ?.filter((g) => g.id !== UNKNOWN)
    .forEach((g, i) => groupColor.set(g.id, palette[i] ?? theme.axis))
  const colors = items.map((item) => {
    if (item.label === UNKNOWN) return theme.unknown
    if (item.label === OTHER) return theme.text
    if (!groups) return palette[0]!
    return (item.group && groupColor.get(item.group)) || theme.axis
  })
  const present = new Set(items.map((d) => d.group).filter((g) => g && g !== UNKNOWN))
  const legend = (groups ?? [])
    .filter((g) => present.has(g.id))
    .map((g) => ({ group: g.id, label: g.label, color: groupColor.get(g.id) ?? theme.axis }))
  return { colors, legend }
}

/** Height in px for a horizontal bar chart with `n` bars. */
export function categoryBarsHeight(n: number): number {
  return Math.max(120, n * 24 + 24)
}

export interface CategoryBarsOptionInput {
  items: readonly CategoryItem[]
  colors: readonly string[]
  /** Axis label width in px before truncation. */
  labelWidth?: number
  groupLabel?: (group: string) => string
  /** Display text of a label (default `formatCategory`; `other`/`unknown` always prettified). */
  formatLabel?: (label: string) => string
}

/** Horizontal bars, largest on top, count printed at each bar's end. */
export function buildCategoryBarsOption(
  input: CategoryBarsOptionInput,
  theme: ChartTheme,
): EChartsOption {
  const { items, colors, labelWidth = 150, groupLabel } = input
  const custom = input.formatLabel ?? formatCategory
  const display = (label: string) =>
    label === OTHER || label === UNKNOWN ? formatCategory(label) : custom(label)
  const total = items.reduce((a, d) => a + d.count, 0)
  const max = Math.max(0, ...items.map((d) => d.count))
  return {
    animationDuration: 200,
    textStyle: { fontFamily: theme.fontFamily, color: theme.text, fontSize: FONT_SIZE },
    grid: {
      left: 4,
      right: 56,
      top: 4,
      bottom: 4,
      outerBoundsMode: 'same',
      outerBoundsContain: 'axisLabel',
    },
    tooltip: {
      trigger: 'item',
      confine: true,
      formatter: (p: unknown) => {
        const item = items[(p as { dataIndex: number }).dataIndex]
        if (!item) return ''
        const group = item.group && groupLabel ? ` · ${escapeHtml(groupLabel(item.group))}` : ''
        return `${escapeHtml(display(item.label))}${group}<br/>${formatCount(item.count)} (${formatShare(item.count, total)})`
      },
    },
    xAxis: { type: 'value', show: false, min: 0, max: max > 0 ? max : 1 },
    yAxis: {
      type: 'category',
      inverse: true,
      data: items.map((d) => display(d.label)),
      axisTick: { show: false },
      axisLine: { lineStyle: { color: theme.axis } },
      axisLabel: {
        color: theme.text,
        fontSize: FONT_SIZE,
        width: labelWidth,
        overflow: 'truncate',
      },
    },
    series: [
      {
        type: 'bar',
        data: items.map((d, i) => ({ value: d.count, itemStyle: { color: colors[i] } })),
        barCategoryGap: '28%',
        label: {
          show: true,
          position: 'right',
          color: theme.text,
          fontSize: FONT_SIZE,
          formatter: (p: unknown) => formatCount((p as { value: number }).value),
        },
      },
    ],
  }
}

/** Segment colours for a stacked share bar: palette in order, `unknown` grey. */
export function shareColors(items: readonly CategoryItem[], theme: ChartTheme): string[] {
  let next = 0
  return items.map((d) =>
    d.label === UNKNOWN ? theme.unknown : (theme.categorical[next++] ?? theme.axis),
  )
}

/** Single 100% stacked horizontal bar, one series per category, legend below. */
export function buildStackedShareOption(
  items: readonly CategoryItem[],
  theme: ChartTheme,
): EChartsOption {
  const total = items.reduce((a, d) => a + d.count, 0)
  const colors = shareColors(items, theme)
  const pct = (count: number) => (total > 0 ? (count / total) * 100 : 0)
  const legendText = new Map(
    items.map((d) => [
      formatCategory(d.label),
      `${formatCategory(d.label)}  ${formatCount(d.count)} (${formatShare(d.count, total)})`,
    ]),
  )
  return {
    animationDuration: 200,
    textStyle: { fontFamily: theme.fontFamily, color: theme.text, fontSize: FONT_SIZE },
    grid: { left: 0, right: 0, top: 4, height: 28 },
    tooltip: {
      trigger: 'item',
      confine: true,
      formatter: (p: unknown) => {
        const item = items[(p as { seriesIndex: number }).seriesIndex]
        if (!item) return ''
        return `${escapeHtml(formatCategory(item.label))}: ${formatCount(item.count)} (${formatShare(item.count, total)})`
      },
    },
    legend: {
      bottom: 0,
      left: 0,
      icon: 'roundRect',
      itemWidth: 10,
      itemHeight: 10,
      selectedMode: false,
      textStyle: { color: theme.text, fontSize: FONT_SIZE },
      formatter: (name: string) => legendText.get(name) ?? name,
    },
    xAxis: { type: 'value', min: 0, max: 100, show: false },
    yAxis: { type: 'category', data: [''], show: false },
    series: items.map((d, i) => ({
      type: 'bar',
      name: formatCategory(d.label),
      stack: 'share',
      data: [pct(d.count)],
      barWidth: 28,
      itemStyle: {
        color: colors[i],
      },
      label: {
        show: pct(d.count) >= 12,
        position: 'inside',
        color: labelColorOn(colors[i] ?? theme.unknown),
        fontSize: FONT_SIZE,
        fontWeight: 600,
        formatter: () => formatShare(d.count, total),
      },
    })),
  }
}
