// Short text versions of the charts, read by screen readers next to each canvas.
import { OTHER, UNKNOWN } from '../../engine'
import { formatCount } from '../layout/format'
import type { CategoryItem, HistogramBin } from './adapters'
import { formatCategory } from './format'
import { binLabel } from './options'

/**
 * One sentence about a histogram: the range that has samples, the fullest bin and the unknowns,
 * e.g. "Values from 15 to 45. Most samples in 20–25 (512). 4,547 unknown."
 */
export function histogramSummary(
  bins: readonly HistogramBin[],
  unknownCount: number,
  formatX: (value: number) => string,
): string {
  const filled = bins.filter((b) => b.count > 0)
  const parts: string[] = []
  const first = filled[0]
  const last = filled[filled.length - 1]
  if (first && last) {
    parts.push(`Values from ${formatX(first.start)} to ${formatX(last.end)}.`)
    const peak = filled.reduce((a, b) => (b.count > a.count ? b : a))
    parts.push(`Most samples in ${binLabel(peak, formatX)} (${formatCount(peak.count)}).`)
  } else {
    parts.push('No samples with a value.')
  }
  parts.push(`${formatCount(unknownCount)} unknown.`)
  return parts.join(' ')
}

/** Every bar with its count, in display order, e.g. "healthy 2,989; Other 165; Unknown 64." */
export function categorySummary(
  items: readonly CategoryItem[],
  formatLabel: (label: string) => string = formatCategory,
): string {
  const text = items
    .map((d) => {
      const name =
        d.label === OTHER || d.label === UNKNOWN ? formatCategory(d.label) : formatLabel(d.label)
      return `${name} ${formatCount(d.count)}`
    })
    .join('; ')
  return text ? `${text}.` : ''
}
