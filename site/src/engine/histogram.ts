import type { Histogram, HistogramSpec, NumericColumn } from './types'

export const DEFAULT_BINS = 20

/** Columns that default to log-spaced bins (sequencing depth). */
export const LOG_SCALE_COLUMNS: ReadonlySet<string> = new Set(['read_count', 'base_count'])

/** Fixed bin layout for one numeric column; computed once, reused on every update. */
export interface BinLayout {
  scale: 'linear' | 'log'
  edges: Float64Array
  bins: number
  /** Start of the domain in bin space (value or log10(value)). */
  start: number
  /** Bin width in bin space. */
  width: number
}

/** Min/max of the known values; `[NaN, NaN]` when there are none. `positiveMin` for log. */
export function knownExtent(values: ArrayLike<number>): {
  min: number
  max: number
  positiveMin: number
} {
  let min = Infinity
  let max = -Infinity
  let positiveMin = Infinity
  for (let i = 0; i < values.length; i++) {
    const v = values[i]!
    if (v !== v) continue // NaN
    if (v < min) min = v
    if (v > max) max = v
    if (v > 0 && v < positiveMin) positiveMin = v
  }
  return min === Infinity
    ? { min: NaN, max: NaN, positiveMin: NaN }
    : { min, max, positiveMin: positiveMin === Infinity ? NaN : positiveMin }
}

/** Decide bin edges for a column from its spec (or defaults) and the full-data extent. */
export function binLayout(column: NumericColumn, spec: HistogramSpec = {}): BinLayout {
  const scale = spec.scale ?? (LOG_SCALE_COLUMNS.has(column.name) ? 'log' : 'linear')
  const extent = spec.domain ? null : knownExtent(column.values)
  if (scale === 'log') {
    let lo = spec.domain ? spec.domain[0] : (extent?.positiveMin ?? NaN)
    let hi = spec.domain ? spec.domain[1] : (extent?.max ?? NaN)
    if (!(lo > 0)) lo = 1
    if (!(hi > lo)) hi = lo * 10
    const bins = Math.max(1, Math.floor(spec.bins ?? DEFAULT_BINS))
    const start = Math.log10(lo)
    const width = (Math.log10(hi) - start) / bins
    const edges = new Float64Array(bins + 1)
    for (let i = 0; i <= bins; i++) edges[i] = 10 ** (start + i * width)
    edges[0] = lo
    edges[bins] = hi
    return { scale, edges, bins, start, width }
  }
  let lo = spec.domain ? spec.domain[0] : (extent?.min ?? NaN)
  let hi = spec.domain ? spec.domain[1] : (extent?.max ?? NaN)
  if (!Number.isFinite(lo)) lo = 0
  if (!Number.isFinite(hi) || hi < lo) hi = lo
  let bins: number
  let width: number
  if (spec.binWidth && spec.binWidth > 0) {
    width = spec.binWidth
    lo = Math.floor(lo / width) * width
    hi = Math.max(Math.ceil(hi / width) * width, lo + width)
    bins = Math.round((hi - lo) / width)
  } else {
    bins = Math.max(1, Math.floor(spec.bins ?? DEFAULT_BINS))
    if (hi === lo) hi = lo + 1
    width = (hi - lo) / bins
  }
  const edges = new Float64Array(bins + 1)
  for (let i = 0; i <= bins; i++) edges[i] = lo + i * width
  edges[bins] = hi
  return { scale: 'linear', edges, bins, start: lo, width }
}

/** Bin of a known value; values outside the domain are clamped to the first/last bin. */
export function binOf(layout: BinLayout, v: number): number {
  let x: number
  if (layout.scale === 'log') {
    if (v <= 0) return 0
    x = Math.log10(v)
  } else {
    x = v
  }
  const b = Math.floor((x - layout.start) / layout.width)
  return b < 0 ? 0 : b >= layout.bins ? layout.bins - 1 : b
}

/** Count `rows` (indices; `count` of them) of `values` into a fresh histogram. */
export function histogramOf(
  layout: BinLayout,
  values: Float32Array | Float64Array,
  rows: Uint32Array,
  count: number,
): Histogram {
  const counts = new Uint32Array(layout.bins)
  let unknown = 0
  for (let k = 0; k < count; k++) {
    const v = values[rows[k]!]!
    if (v !== v) unknown++
    else counts[binOf(layout, v)]!++
  }
  return { scale: layout.scale, edges: layout.edges.slice(), counts, unknown }
}

/** Add `rows` to an existing histogram (used for facets: selection + rows failing one filter). */
export function addToHistogram(
  layout: BinLayout,
  hist: Histogram,
  values: Float32Array | Float64Array,
  rows: Uint32Array,
  count: number,
): void {
  const counts = hist.counts
  for (let k = 0; k < count; k++) {
    const v = values[rows[k]!]!
    if (v !== v) hist.unknown++
    else counts[binOf(layout, v)]!++
  }
}
