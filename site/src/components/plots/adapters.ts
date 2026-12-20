// Pure adapters from engine `Results` (+ the categorical dictionaries in `DatasetInfo`) to the
// plain props of the plot components. No React, no DOM: tested directly.
import { OTHER, topN, UNKNOWN, type HistogramSpec, type Results } from '../../engine'
import type { ColumnMeta, HealthVocabulary } from '../../worker/loader'
import { formatCompact } from './format'

/** Age histogram bin width in years (spec: 5-year bins). */
export const AGE_BIN_WIDTH = 5

/** BMI histogram bin width (kg/m²). Edges are multiples of 2, so 18.5/25/30 sit inside bins. */
export const BMI_BIN_WIDTH = 2

/** Log-spaced bins for sequencing depth. */
export const DEPTH_BINS = 30

/** Bars shown before the rest is folded into "other" (spec: top 15). */
export const TOP_N = 15

/**
 * Histogram settings for the plots: pass as `EvaluateOptions.histograms`. No fixed domains:
 * values outside a domain would be clamped into the end bins and form false spikes.
 */
export const PLOT_HISTOGRAMS: Record<string, HistogramSpec> = {
  age_years: { binWidth: AGE_BIN_WIDTH },
  bmi: { binWidth: BMI_BIN_WIDTH },
  read_count: { scale: 'log', bins: DEPTH_BINS },
}

export interface ReferenceLine {
  value: number
  label: string
}

/** WHO adult BMI cut-offs; the label names the class that starts at the line. */
export const BMI_REFERENCE_LINES: ReferenceLine[] = [
  { value: 18.5, label: 'normal' },
  { value: 25, label: 'overweight' },
  { value: 30, label: 'obese' },
]

/** Fixed display props per histogram column (spread into `<Histogram>`). */
export const HISTOGRAM_PRESETS: Record<
  string,
  {
    xLabel: string
    scale?: 'linear' | 'log'
    referenceLines?: ReferenceLine[]
    formatX?: (value: number) => string
    /** Value grid lines, where reading values matters. */
    valueGrid?: boolean
  }
> = {
  age_years: { xLabel: 'Age (years)' },
  bmi: { xLabel: 'BMI (kg/m²)', referenceLines: BMI_REFERENCE_LINES },
  read_count: {
    xLabel: 'Reads per sample',
    scale: 'log',
    formatX: formatCompact,
    valueGrid: true,
  },
}

export interface HistogramBin {
  start: number
  end: number
  count: number
}

export interface HistogramData {
  bins: HistogramBin[]
  unknownCount: number
}

/** Histogram of the selection for one numeric column, or `null` if the column is absent. */
export function histogramFromResults(results: Results, column: string): HistogramData | null {
  const hist = results.histograms[column]
  if (!hist) return null
  const bins: HistogramBin[] = []
  for (let i = 0; i < hist.counts.length; i++) {
    bins.push({ start: hist.edges[i]!, end: hist.edges[i + 1]!, count: hist.counts[i]! })
  }
  return { bins, unknownCount: hist.unknown }
}

export interface CategoryItem {
  label: string
  count: number
  /** Optional colour group (e.g. `health_group` of a `health_label`). */
  group?: string
}

/** Ensure an `unknown` entry exists (count 0 if missing) and sits last. */
function withUnknown(items: CategoryItem[]): CategoryItem[] {
  const unknown = items.find((d) => d.label === UNKNOWN)
  const rest = items.filter((d) => d.label !== UNKNOWN)
  return [...rest, unknown ?? { label: UNKNOWN, count: 0 }]
}

/**
 * Top-N bars for a categorical column: top `n` by count, then `other`, then `unknown` (always
 * present, 0 if none). `values` is the column's dictionary from `DatasetInfo.columns[].values`.
 * Returns `null` if the column is absent from the results.
 */
export function categoryItemsFromResults(
  results: Results,
  column: string,
  values: readonly string[],
  n: number = TOP_N,
): CategoryItem[] | null {
  const counts = results.counts[column]
  if (!counts) return null
  return withUnknown(topN(values, counts, n))
}

/** Health-state bars (`health_label`) with each label's `health_group` attached. */
export function healthItemsFromResults(
  results: Results,
  values: readonly string[],
  health: HealthVocabulary,
  column = 'health_label',
  n: number = TOP_N,
): CategoryItem[] | null {
  const items = categoryItemsFromResults(results, column, values, n)
  if (!items) return null
  const groupOf = new Map(health.labels.map((l) => [l.label, l.group]))
  return items.map((item) => {
    const group = item.label === UNKNOWN ? UNKNOWN : groupOf.get(item.label)
    return item.label === OTHER || group == null ? item : { ...item, group }
  })
}

/** Fixed segment order for the small stacked-share fields. */
export const SHARE_ORDER: Record<string, string[]> = {
  sex: ['female', 'male'],
  antibiotics: ['yes', 'no'],
}

/**
 * All values of a small categorical field in a fixed order (`order` first, then any other
 * values by count), with `unknown` always last. Zero-count known values are dropped.
 */
export function shareItemsFromResults(
  results: Results,
  column: string,
  values: readonly string[],
  order: readonly string[] = SHARE_ORDER[column] ?? [],
): CategoryItem[] | null {
  const counts = results.counts[column]
  if (!counts) return null
  const byLabel = new Map<string, number>()
  values.forEach((label, code) =>
    byLabel.set(label, (byLabel.get(label) ?? 0) + (counts[code] ?? 0)),
  )
  const unknown = byLabel.get(UNKNOWN) ?? 0
  byLabel.delete(UNKNOWN)
  const known = [...byLabel.entries()]
    .filter(([, count]) => count > 0)
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => {
      const ia = order.indexOf(a.label)
      const ib = order.indexOf(b.label)
      if (ia !== -1 || ib !== -1) return (ia === -1 ? Infinity : ia) - (ib === -1 ? Infinity : ib)
      return b.count - a.count || a.label.localeCompare(b.label)
    })
  return [...known, { label: UNKNOWN, count: unknown }]
}

export interface CompletenessItem {
  name: string
  label: string
  known: number
  unknown: number
}

/**
 * Known vs unknown per metadata field for the selection, most complete first (ties by label).
 * Uses `columns.json` for labels and order of candidates; `id` columns are skipped (always
 * known). Without metadata every column in the results is listed under its own name.
 */
export function completenessFromResults(
  results: Results,
  columns: readonly Pick<ColumnMeta, 'name' | 'label' | 'kind'>[] | null,
): CompletenessItem[] {
  const fields =
    columns ??
    Object.keys(results.completeness).map((name) => ({ name, label: name, kind: 'cat' as const }))
  const items: CompletenessItem[] = []
  for (const field of fields) {
    if (field.kind === 'id') continue
    const c = results.completeness[field.name]
    if (!c) continue
    items.push({ name: field.name, label: field.label || field.name, ...c })
  }
  const share = (d: CompletenessItem) =>
    d.known + d.unknown > 0 ? d.known / (d.known + d.unknown) : 0
  return items.sort((a, b) => share(b) - share(a) || a.label.localeCompare(b.label))
}
