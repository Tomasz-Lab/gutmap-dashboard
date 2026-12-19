/** Pure helpers for the range filter: value <-> track position, stepping, formatting. */

export type RangeScale = 'linear' | 'log'
export type Domain = readonly [number, number]

/** Smallest positive value used as the lower end of a log domain that starts at or below 0. */
const LOG_FLOOR = 1

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/** The domain made usable for a scale: ordered, and strictly positive for log. */
export function normalizeDomain(domain: Domain, scale: RangeScale): [number, number] {
  let [lo, hi] = domain[0] <= domain[1] ? domain : [domain[1], domain[0]]
  if (scale === 'log') {
    if (lo <= 0) lo = Math.min(LOG_FLOOR, hi > 0 ? hi : LOG_FLOOR)
    if (hi <= lo) hi = lo
  }
  return [lo, hi]
}

/** Position of `value` on the track, 0 (domain min) .. 1 (domain max), clamped. */
export function valueToFraction(value: number, domain: Domain, scale: RangeScale): number {
  const [lo, hi] = normalizeDomain(domain, scale)
  if (hi === lo) return 0
  if (scale === 'log') {
    const v = Math.max(value, lo)
    return clamp((Math.log10(v) - Math.log10(lo)) / (Math.log10(hi) - Math.log10(lo)), 0, 1)
  }
  return clamp((value - lo) / (hi - lo), 0, 1)
}

/** Inverse of `valueToFraction`. */
export function fractionToValue(fraction: number, domain: Domain, scale: RangeScale): number {
  const [lo, hi] = normalizeDomain(domain, scale)
  const f = clamp(fraction, 0, 1)
  if (scale === 'log') {
    const l = Math.log10(lo)
    return 10 ** (l + f * (Math.log10(hi) - l))
  }
  return lo + f * (hi - lo)
}

/** Rounds to `digits` significant digits (log-scale values: 1234567 -> 1230000). */
export function roundSignificant(value: number, digits = 3): number {
  if (value === 0 || !Number.isFinite(value)) return value
  return Number(value.toPrecision(digits))
}

/**
 * Snaps a value to the scale's grid and clamps it to the domain.
 * Linear: multiples of `step` from the domain min (no snapping without a step).
 * Log: three significant digits.
 */
export function snapValue(value: number, domain: Domain, scale: RangeScale, step?: number): number {
  const [lo, hi] = normalizeDomain(domain, scale)
  let v = clamp(value, lo, hi)
  if (scale === 'log') v = roundSignificant(v)
  else if (step && step > 0) v = lo + Math.round((v - lo) / step) * step
  // Clean float noise (0.1 + 0.2) and keep the result inside the domain.
  return clamp(Number(v.toPrecision(12)), lo, hi)
}

/** Default keyboard step: `step` if given, else 1/100 of the track. */
export function defaultStep(domain: Domain, step?: number): number {
  if (step && step > 0) return step
  const span = Math.abs(domain[1] - domain[0])
  return span > 0 ? span / 100 : 1
}

export type StepKey = 'up' | 'down' | 'pageUp' | 'pageDown'

/**
 * The value after one keyboard step from `value`.
 * Linear: +-step (PageUp/PageDown: 10 steps). Log: +-1 % of the track (PageUp/PageDown: 10 %).
 * The result is snapped and clamped to the domain, and always moves when it can.
 */
export function stepValue(
  value: number,
  key: StepKey,
  domain: Domain,
  scale: RangeScale,
  step?: number,
): number {
  const dir = key === 'up' || key === 'pageUp' ? 1 : -1
  const big = key === 'pageUp' || key === 'pageDown' ? 10 : 1
  if (scale === 'log') {
    const f = valueToFraction(value, domain, scale) + (dir * big) / 100
    let next = snapValue(fractionToValue(f, domain, scale), domain, scale)
    // Rounding to significant digits can land back on the start value; force progress.
    if (next === value)
      next = snapValue(fractionToValue(f + dir / 100, domain, scale), domain, scale)
    return next
  }
  return snapValue(value + dir * big * defaultStep(domain, step), domain, scale, step)
}

const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 })
const plain = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 })

/** Default label for a range value: compact (1.2M) on a log scale, else up to 2 decimals. */
export function formatRangeValue(value: number, scale: RangeScale): string {
  return scale === 'log' ? compact.format(value) : plain.format(value)
}

/** Parses a number typed by the user ("1e6", "1,000", " 25 "); `undefined` when empty, `NaN` when invalid. */
export function parseNumberInput(text: string): number | undefined {
  const t = text.trim().replaceAll(',', '').replaceAll('_', '')
  if (t === '') return undefined
  return Number(t)
}
