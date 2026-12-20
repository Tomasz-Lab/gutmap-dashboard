import { useEffect, useState } from 'react'
import { subscribeTheme } from '../../styles/theme'

// The map's colour ramp (ADR 0014 section 4): the viridis steps from `--chart-map-low` to
// `--chart-map-high`, per theme ("more samples = more contrast with the ground"). No ECharts
// import here: the legend in the dashboard chunk and the map canvas share these stops.

const VIRIDIS = [
  '#440154',
  '#472d7b',
  '#3b528b',
  '#2c728e',
  '#21918c',
  '#28ae80',
  '#5ec962',
  '#addc30',
  '#fde725',
]
/** Dark theme ramp (steps 4–9), used when the tokens cannot be read (tests without CSS). */
const FALLBACK = { low: VIRIDIS[3]!, high: VIRIDIS[8]! }

/**
 * Ramp stops, low → high: the viridis steps between `low` and `high` inclusive, reversed when
 * `high` comes first (paper). Colours not on the scale give just the two ends.
 */
export function rampStops(low: string, high: string, sequential: readonly string[]): string[] {
  const seq = sequential.map((c) => c.trim().toLowerCase())
  const i = seq.indexOf(low.trim().toLowerCase())
  const j = seq.indexOf(high.trim().toLowerCase())
  if (i < 0 || j < 0 || i === j) return [low, high]
  return i < j ? sequential.slice(i, j + 1) : sequential.slice(j, i + 1).reverse()
}

/** Reads the current theme's ramp from the tokens. */
export function readMapRamp(root: Element = document.documentElement): string[] {
  const style = getComputedStyle(root)
  const get = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback
  const sequential = VIRIDIS.map((c, i) => get(`--chart-seq-${i + 1}`, c))
  return rampStops(
    get('--chart-map-low', FALLBACK.low),
    get('--chart-map-high', FALLBACK.high),
    sequential,
  )
}

/** The ramp, re-read when the theme changes. */
export function useMapRamp(): string[] {
  const [ramp, setRamp] = useState(() => readMapRamp())
  useEffect(() => subscribeTheme(() => setRamp(readMapRamp())), [])
  return ramp
}

/** CSS gradient of the ramp, left to right, for the legend. */
export function rampGradient(stops: readonly string[]): string {
  return `linear-gradient(90deg, ${stops.join(', ')})`
}
