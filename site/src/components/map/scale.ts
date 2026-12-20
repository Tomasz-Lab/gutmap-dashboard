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

const integer = new Intl.NumberFormat('en-US')
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 })

/** Legend label for a count: `1`, `250`, `1,000`, `25,000`, then compact (`150K`, `1.5M`). */
export function formatTickLabel(count: number): string {
  return count < 100_000 ? integer.format(count) : compact.format(count)
}

export interface ScaleTick {
  /** Sample count at the tick. */
  count: number
  label: string
  /** Position along the ramp, 0–100. */
  at: number
}

/** At most this many ticks under the ramp. */
const MAX_TICKS = 5

/** 1, 2, 2.5 or 5 × 10^n, the smallest such step ≥ `raw`. */
function niceStep(raw: number): number {
  const power = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].find((m) => m * power >= raw - 1e-9) ?? 10
  return step * power
}

/**
 * Ticks for the ramp legend at "nice" counts. Log: powers of ten from 1 (every second one when
 * there would be more than five). Linear: 1, then multiples of a 1/2/2.5/5 step.
 */
export function scaleTicks([min, max]: [number, number], scale: MapScale): ScaleTick[] {
  const span = max - min
  const tick = (count: number): ScaleTick => ({
    count,
    label: formatTickLabel(count),
    at: ((toScaleValue(count, scale) - min) / span) * 100,
  })
  if (scale === 'log') {
    const top = Math.floor(max + 1e-9)
    const every = Math.ceil((top + 1) / MAX_TICKS)
    const ticks: ScaleTick[] = []
    for (let k = 0; k <= top; k += every) ticks.push(tick(10 ** k))
    return ticks
  }
  // Counts are whole numbers, so the step is at least 1.
  const step = niceStep(Math.max(1, span / (MAX_TICKS - 1)))
  const ticks = [tick(min)]
  // Skip a first multiple that would sit on top of the `1` label.
  for (let v = step; v <= max + 1e-9; v += step) {
    if (v - min >= step * 0.5) ticks.push(tick(v))
  }
  return ticks.slice(0, MAX_TICKS)
}
