import { formatCount } from '../layout/format'
import type { CompletenessItem } from './adapters'

export { formatCount }

const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 })
const decimal = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 })

/** Short number for axes: 1.2M, 35K, 980. */
export function formatCompact(value: number): string {
  return compact.format(value)
}

/** Plain number with at most one decimal: 18.5, 25. */
export function formatNumber(value: number): string {
  return decimal.format(value)
}

/**
 * Whole-percent share of `part` in `total` that never rounds a partial share to 0% or 100%:
 * `<1%` for tiny shares, at most `99%` while anything is missing. `–` when total is 0.
 */
export function formatShare(part: number, total: number): string {
  if (total <= 0) return '\u2013'
  if (part <= 0) return '0%'
  if (part >= total) return '100%'
  const pct = (part / total) * 100
  if (pct < 1) return '<1%'
  return `${Math.min(99, Math.round(pct))}%`
}

/** Display name of a category value (`unknown` → `Unknown`, snake_case → spaced). */
export function formatCategory(label: string): string {
  const text = label.replace(/_/g, ' ')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** "Age: 38% known (1,900 of 5,000)". */
export function completenessText(item: CompletenessItem): string {
  const total = item.known + item.unknown
  return `${item.label}: ${formatShare(item.known, total)} known (${formatCount(item.known)} of ${formatCount(total)})`
}

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}

/** Escape text for ECharts HTML tooltips (labels come from the data). */
export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => HTML_ESCAPES[c]!)
}
