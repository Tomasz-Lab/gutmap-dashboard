import { UNKNOWN } from './types'

export const OTHER = 'other'

export interface Bar {
  label: string
  count: number
}

/**
 * Top `n` labels by count (ties by label), then one `other` bar with the rest, then the
 * `unknown` bar. Unknown is never folded into `other` (spec: unknown is always visible).
 * Zero-count labels are dropped; `other`/`unknown` appear only when non-zero.
 */
export function topN(values: readonly string[], counts: ArrayLike<number>, n: number): Bar[] {
  const bars: Bar[] = []
  let unknown = 0
  for (let code = 0; code < values.length; code++) {
    const count = counts[code] ?? 0
    const label = values[code]!
    if (label === UNKNOWN) unknown += count
    else if (count > 0) bars.push({ label, count })
  }
  bars.sort((a, b) => b.count - a.count || (a.label < b.label ? -1 : a.label > b.label ? 1 : 0))
  const top = bars.slice(0, Math.max(0, n))
  let rest = 0
  for (let i = top.length; i < bars.length; i++) rest += bars[i]!.count
  if (rest > 0) top.push({ label: OTHER, count: rest })
  if (unknown > 0) top.push({ label: UNKNOWN, count: unknown })
  return top
}
