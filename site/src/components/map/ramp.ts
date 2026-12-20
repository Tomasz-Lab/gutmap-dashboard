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

const rgb = (hex: string): [number, number, number] => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  const n = m ? parseInt(m[1]!, 16) : 0x808080
  return [n >> 16, (n >> 8) & 255, n & 255]
}

/** Colour at `t` (0–1, clamped) along the ramp, linear in sRGB between stops, as `#rrggbb`. */
export function rampColor(stops: readonly string[], t: number): string {
  if (stops.length === 0) return '#808080'
  if (stops.length === 1) return stops[0]!
  const x = Math.min(1, Math.max(0, Number.isFinite(t) ? t : 0)) * (stops.length - 1)
  const i = Math.min(stops.length - 2, Math.floor(x))
  const f = x - i
  const a = rgb(stops[i]!)
  const b = rgb(stops[i + 1]!)
  return `#${a
    .map((v, k) =>
      Math.round(v + (b[k]! - v) * f)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`
}

/** CSS gradient of the ramp, left to right, for the legend. */
export function rampGradient(stops: readonly string[]): string {
  return `linear-gradient(90deg, ${stops.join(', ')})`
}
