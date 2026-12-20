// Pure ECharts option builders for the plot components (tested without a canvas).
// Every plot uses the shared chrome of `chartChrome` (ADR 0014 §3–4): mono ticks, an x axis
// hairline, no y axis line, ink for single series, Okabe-Ito for categories, hatched unknown.
import { OTHER, UNKNOWN } from '../../engine'
import type { ChartTheme, EChartsOption } from '../charts'
import {
  CHART_FONT_SIZE,
  chartChrome,
  HEALTH_GROUP_CATEGORY,
  labelColorOn,
  monoHtml,
  unknownStyle,
  VALUE_CATEGORY,
} from '../charts/theme'
import type { CategoryItem, HistogramBin, ReferenceLine } from './adapters'
import {
  escapeHtml,
  formatCategory,
  formatCompact,
  formatCount,
  formatNumber,
  formatShare,
} from './format'

const FONT_SIZE = CHART_FONT_SIZE
/** Category names next to bars (sans, like the legend labels). */
const NAME_SIZE = 11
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
  /** Value grid lines (`--chart-grid`), only where reading values matters. Default off. */
  valueGrid?: boolean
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
 * Histogram: one ink bar per bin, an empty gap category, then a hatched grey `Unknown` bar with
 * its count. A second value axis over the category indices (bin i spans [i, i+1]) carries the
 * tick labels at true bin-edge values and the reference lines at exact fractional positions, so
 * lines at 18.5/25/30 land correctly inside 2-unit bins and log bins get ticks at powers of ten.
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
  const chrome = chartChrome(theme)
  const data = [
    ...known.map((value) => ({ value, itemStyle: { color: theme.ink } })),
    { value: null },
    {
      value: unknownCount,
      itemStyle: unknownStyle(theme),
      label: {
        show: true,
        position: 'top',
        distance: 3,
        ...chrome.label,
        formatter: (p: unknown) => formatCount((p as { value: number }).value),
      },
    },
  ]
  const unknownIndex = categories.length - 1
  const lines = referenceLines
    .map((line) => ({ line, x: binPosition(bins, line.value, scale) }))
    .filter((d): d is { line: ReferenceLine; x: number } => d.x != null)
  const ticks = histogramTicks(bins, scale)
    .map((v) => binPosition(bins, v, scale))
    .filter((x): x is number => x != null)
  const total = known.reduce((a, b) => a + b, 0) + unknownCount
  const count = (n: number) => monoHtml(`${formatCount(n)} (${formatShare(n, total)})`, theme)

  return {
    animationDuration: 200,
    textStyle: chrome.textStyle,
    grid: {
      left: 4,
      right: 8,
      // Room above the plot for the two-line reference-line labels (value, then name), or
      // for the count above the unknown bar.
      top: lines.length > 0 ? 12 + REF_LABEL_HEIGHT : 18,
      bottom: 4,
      outerBoundsMode: 'same',
      outerBoundsContain: 'all',
    },
    tooltip: {
      ...chrome.tooltip,
      trigger: 'item',
      formatter: (p: unknown) => {
        const { dataIndex, value } = p as { dataIndex: number; value: number }
        if (dataIndex === unknownIndex) return `Unknown: ${count(value)}`
        const bin = bins[dataIndex]
        if (!bin) return ''
        return `${escapeHtml(xLabel)} ${binLabel(bin, formatX)}: ${count(value)}`
      },
    },
    xAxis: [
      {
        // Bars and the baseline hairline; only the "Unknown" category is labelled here.
        type: 'category',
        data: categories,
        axisTick: { show: false },
        axisLine: chrome.xLine,
        axisLabel: {
          ...chrome.label,
          interval: 0,
          formatter: (_: string, index: number) => (index === unknownIndex ? 'Unknown' : ''),
        },
      },
      {
        // Bin-index axis: tick labels at true values, outward ticks and reference lines.
        type: 'value',
        position: 'bottom',
        min: 0,
        max: categories.length,
        name: xLabel.toUpperCase(),
        nameLocation: 'middle',
        nameGap: 28,
        nameTextStyle: chrome.name,
        axisLine: { show: false },
        splitLine: { show: false },
        axisTick: { ...chrome.xTick, customValues: ticks },
        axisLabel: {
          ...chrome.label,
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
      axisLine: chrome.yLine,
      axisTick: chrome.yTick,
      axisLabel: { ...chrome.label, formatter: formatCompact },
      splitLine: chrome.grid(input.valueGrid ?? false),
    },
    series: [
      {
        type: 'bar',
        name: xLabel,
        data,
        // 1 px between histogram bars.
        barCategoryGap: 1,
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
          lineStyle: { color: theme.strong, type: 'dashed', width: 1, opacity: 0.6 },
          label: {
            // Horizontal, above the plot: rotated labels inside it were clipped at the top.
            position: 'end',
            distance: 2,
            ...chrome.label,
            fontSize: FONT_SIZE - 0.5,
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
  /**
   * Legend entries (colour → label) when coloured by group, in vocabulary order. Groups that
   * share a colour (the landing's "Other") are one entry. `Unknown` is always last, also at 0.
   */
  legend: { group: string; label: string; color: string; unknown?: boolean }[]
}

/** Label of the legend entry for the groups the landing folds into "Other" (yellow). */
export const OTHER_GROUPS_LABEL = 'Other groups'

/**
 * Colours for category bars: `--chart-ink` by default (one series); with `groups`, the
 * landing's health colours (`HEALTH_GROUP_CATEGORY`). The "other" bucket is a neutral grey and
 * `unknown` the hatched grey (`unknownStyle`).
 */
export function categoryColors(
  items: readonly CategoryItem[],
  theme: ChartTheme,
  groups?: readonly { id: string; label: string }[],
): CategoryColors {
  const groupColor = (group: string | undefined) => {
    const index = group === undefined ? undefined : HEALTH_GROUP_CATEGORY[group]
    return (index !== undefined && theme.categorical[index]) || theme.axis
  }
  const colors = items.map((item) => {
    if (item.label === UNKNOWN) return theme.unknown
    if (item.label === OTHER) return theme.axis
    if (!groups) return theme.ink
    return groupColor(item.group)
  })
  if (!groups) return { colors, legend: [] }
  const present = new Set(items.map((d) => d.group).filter((g) => g && g !== UNKNOWN))
  // Groups with a colour of their own in vocabulary order, then the shared "Other groups"
  // entry (as on the landing), then Unknown.
  const legend: CategoryColors['legend'] = []
  const folded: CategoryColors['legend'] = []
  for (const g of groups) {
    if (g.id === UNKNOWN || !present.has(g.id)) continue
    const color = groupColor(g.id)
    const shared = groups.filter((o) => o.id !== UNKNOWN && groupColor(o.id) === color)
    if (shared.length === 1) legend.push({ group: g.id, label: g.label, color })
    else if (!folded.some((e) => e.color === color))
      folded.push({ group: shared.map((o) => o.id).join(' '), label: OTHER_GROUPS_LABEL, color })
  }
  legend.push(...folded)
  const unknownLabel = groups.find((g) => g.id === UNKNOWN)?.label ?? 'Unknown'
  legend.push({ group: UNKNOWN, label: unknownLabel, color: theme.unknown, unknown: true })
  return { colors, legend }
}

/**
 * Rows of a category bar chart: the items in order, with an empty row before a trailing
 * `unknown` so unknown sits apart. `null` marks the gap.
 */
export function categoryRows(items: readonly CategoryItem[]): (CategoryItem | null)[] {
  const last = items.at(-1)
  if (!last || last.label !== UNKNOWN || items.length === 1) return [...items]
  return [...items.slice(0, -1), null, last]
}

/** Height in px for a horizontal bar chart with `n` rows. */
export function categoryBarsHeight(n: number): number {
  return Math.max(120, n * 20 + 16)
}

export interface CategoryBarsOptionInput {
  items: readonly CategoryItem[]
  colors: readonly string[]
  /** Axis label width in px before truncation. */
  labelWidth?: number
  groupLabel?: (group: string) => string
  /** Display text of a label (default `formatCategory`; `other`/`unknown` always prettified). */
  formatLabel?: (label: string) => string
  /** Outline the bars on paper (categorical colours); off for one-ink charts. */
  outlined?: boolean
}

/** Horizontal bars, largest on top, count printed at each bar's end, unknown after a gap. */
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
  const rows = categoryRows(items)
  const chrome = chartChrome(theme)
  const outline =
    input.outlined && theme.outline ? { borderColor: theme.outline, borderWidth: 1 } : {}
  return {
    animationDuration: 200,
    textStyle: chrome.textStyle,
    grid: {
      left: 4,
      right: 56,
      top: 4,
      bottom: 4,
      outerBoundsMode: 'same',
      outerBoundsContain: 'axisLabel',
    },
    tooltip: {
      ...chrome.tooltip,
      trigger: 'item',
      formatter: (p: unknown) => {
        const item = rows[(p as { dataIndex: number }).dataIndex]
        if (!item) return ''
        const group = item.group && groupLabel ? ` · ${escapeHtml(groupLabel(item.group))}` : ''
        return `${escapeHtml(display(item.label))}${group}<br/>${monoHtml(`${formatCount(item.count)} (${formatShare(item.count, total)})`, theme)}`
      },
    },
    xAxis: { type: 'value', show: false, min: 0, max: max > 0 ? max : 1 },
    yAxis: {
      type: 'category',
      inverse: true,
      data: rows.map((d) => (d ? display(d.label) : '')),
      axisTick: { show: false },
      // The bars' baseline, a hairline like the histograms' x axis.
      axisLine: chrome.xLine,
      axisLabel: {
        color: theme.text,
        fontFamily: theme.fontFamily,
        fontSize: NAME_SIZE,
        width: labelWidth,
        overflow: 'truncate',
      },
    },
    series: [
      {
        type: 'bar',
        data: rows.map((d) => {
          if (!d) return { value: null }
          const color = colors[items.indexOf(d)]
          const style =
            d.label === UNKNOWN ? { ...unknownStyle(theme), ...outline } : { color, ...outline }
          return { value: d.count, itemStyle: style }
        }),
        // 4 px between category bars (ADR 0014 §3).
        barCategoryGap: 4,
        label: {
          show: true,
          position: 'right',
          ...chrome.label,
          formatter: (p: unknown) => formatCount((p as { value: number }).value),
        },
      },
    ],
  }
}

/**
 * Segment colours for a stacked share bar: fixed colours for known values (female/male,
 * yes/no, ADR 0014 §4), the remaining palette colours in order for anything else, and the
 * `unknown` grey.
 */
export function shareColors(items: readonly CategoryItem[], theme: ChartTheme): string[] {
  const fixed = new Set(Object.values(VALUE_CATEGORY))
  const free = theme.categorical.filter((_, i) => !fixed.has(i))
  let next = 0
  return items.map((d) => {
    if (d.label === UNKNOWN) return theme.unknown
    const index = VALUE_CATEGORY[d.label.toLowerCase()]
    if (index !== undefined) return theme.categorical[index] ?? theme.axis
    return free[next++] ?? theme.axis
  })
}

/** Single 100% stacked horizontal bar, one series per category, legend below. */
export function buildStackedShareOption(
  items: readonly CategoryItem[],
  theme: ChartTheme,
): EChartsOption {
  const total = items.reduce((a, d) => a + d.count, 0)
  const colors = shareColors(items, theme)
  const chrome = chartChrome(theme)
  const pct = (count: number) => (total > 0 ? (count / total) * 100 : 0)
  // `{n|…}` is the mono count after each legend label.
  const legendText = new Map(
    items.map((d) => [
      formatCategory(d.label),
      `${formatCategory(d.label)} {n|${formatCount(d.count)}}`,
    ]),
  )
  const outline = theme.outline ? { borderColor: theme.outline, borderWidth: 1 } : {}
  return {
    animationDuration: 200,
    textStyle: chrome.textStyle,
    grid: { left: 0, right: 0, top: 4, height: 24 },
    tooltip: {
      ...chrome.tooltip,
      trigger: 'item',
      formatter: (p: unknown) => {
        const item = items[(p as { seriesIndex: number }).seriesIndex]
        if (!item) return ''
        return `${escapeHtml(formatCategory(item.label))}: ${monoHtml(`${formatCount(item.count)} (${formatShare(item.count, total)})`, theme)}`
      },
    },
    legend: {
      bottom: 0,
      left: 0,
      icon: 'circle',
      itemWidth: 9,
      itemHeight: 9,
      itemGap: 14,
      selectedMode: false,
      textStyle: {
        color: theme.text,
        fontFamily: theme.fontFamily,
        fontSize: NAME_SIZE,
        rich: { n: { ...chrome.label, color: theme.strong } },
      },
      formatter: (name: string) => legendText.get(name) ?? name,
    },
    xAxis: { type: 'value', min: 0, max: 100, show: false },
    yAxis: { type: 'category', data: [''], show: false },
    series: items.map((d, i) => ({
      type: 'bar',
      name: formatCategory(d.label),
      stack: 'share',
      data: [pct(d.count)],
      barWidth: 24,
      itemStyle:
        d.label === UNKNOWN
          ? { ...unknownStyle(theme), ...outline }
          : { color: colors[i], ...outline },
      label: {
        show: pct(d.count) >= 12,
        position: 'inside',
        color: labelColorOn(colors[i] ?? theme.unknown),
        fontFamily: theme.fontMono,
        fontSize: FONT_SIZE,
        formatter: () => formatShare(d.count, total),
      },
    })),
  }
}
