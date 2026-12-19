/** Colour scale for the world map: log10 (default, a few countries dominate) or linear. */
export type MapScale = 'log' | 'linear'

/** Maps a sample count (≥ 1) to the value the colour scale works on. */
export function toScaleValue(count: number, scale: MapScale): number {
  return scale === 'log' ? Math.log10(count) : count
}

/** Inverse of `toScaleValue`, for legend labels. */
export function fromScaleValue(value: number, scale: MapScale): number {
  return scale === 'log' ? 10 ** value : value
}

/**
 * Colour-scale domain for the non-zero counts. Countries with 0 samples are not part of the
 * scale. The domain never collapses to a point (one country, or all counts equal).
 */
export function scaleDomain(counts: Iterable<number>, scale: MapScale): [number, number] {
  let max = 0
  for (const c of counts) if (c > max) max = c
  const min = toScaleValue(1, scale)
  const top = max >= 1 ? toScaleValue(max, scale) : min
  return [min, Math.max(top, min + 1)]
}

const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 })

/** Readable legend label for a point on the colour scale, e.g. `1`, `32`, `1.2K`. */
export function formatScaleLabel(value: number, scale: MapScale): string {
  const n = fromScaleValue(value, scale)
  if (n < 1000) return String(n < 10 ? Math.round(n * 10) / 10 : Math.round(n))
  return compact.format(n)
}
