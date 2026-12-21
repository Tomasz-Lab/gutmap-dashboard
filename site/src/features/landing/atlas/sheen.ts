// The atlas "sheen" played when the landing opens the dashboard (#173): a soft light band sweeps
// across the figure (left → right for Start exploring, outwards from the selection for a country
// or study) in the same ease as the button's fill. Cells the band has passed stay a little
// lighter, so the figure ends in a still, lit state that the view transition can fade out.
// Pure timing and shape functions; the engine draws them.

/** Duration of the sheen (ms); the dashboard opens when it has ended. */
export const SHEEN_MS = 560

/** Half-width of the bright leading edge, in normalised figure units (0–1). */
export const SHEEN_BAND = 0.16

/** Highlight level the cells keep after the band has passed. */
export const SHEEN_HOLD = 0.35

/**
 * CSS `cubic-bezier(x1, y1, x2, y2)` as a function of progress (0–1). Solved with Newton steps
 * and a bisection fallback, like the browser does.
 */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number) {
  const cx = 3 * x1
  const bx = 3 * (x2 - x1) - cx
  const ax = 1 - cx - bx
  const cy = 3 * y1
  const by = 3 * (y2 - y1) - cy
  const ay = 1 - cy - by
  const sx = (s: number) => ((ax * s + bx) * s + cx) * s
  const sy = (s: number) => ((ay * s + by) * s + cy) * s
  const dx = (s: number) => (3 * ax * s + 2 * bx) * s + cx
  return (x: number) => {
    if (x <= 0) return 0
    if (x >= 1) return 1
    let s = x
    for (let i = 0; i < 8; i++) {
      const err = sx(s) - x
      if (Math.abs(err) < 1e-6) return sy(s)
      const d = dx(s)
      if (Math.abs(d) < 1e-6) break
      s -= err / d
    }
    let lo = 0
    let hi = 1
    s = x
    for (let i = 0; i < 40; i++) {
      const v = sx(s)
      if (Math.abs(v - x) < 1e-6) break
      if (v < x) lo = s
      else hi = s
      s = (lo + hi) / 2
    }
    return sy(s)
  }
}

/** `--easing-standard` (tokens.css), the ease of the Start exploring button's fill. */
export const easeStandard = cubicBezier(0.2, 0, 0, 1)

const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t)
const smooth = (t: number) => t * t * (3 - 2 * t)

/** Progress (0–1) of a sheen that started at `t0`, at time `now` (ms). */
export function sheenProgress(t0: number, now: number, duration = SHEEN_MS): number {
  return clamp01((now - t0) / duration)
}

/**
 * Position of the band's centre for progress `p`, in normalised figure units: it enters at
 * `-SHEEN_BAND` and leaves past `1 + SHEEN_BAND`, so the figure ends evenly lit.
 */
export function sheenFront(p: number): number {
  return -SHEEN_BAND + (1 + 2 * SHEEN_BAND) * easeStandard(clamp01(p))
}

/**
 * Highlight weight (0–1) of a cell at normalised position `u` (0 = where the sheen starts,
 * 1 = the far edge) when the band is at `front`: 1 at the band's centre, a soft falloff on both
 * sides, and `SHEEN_HOLD` behind the band.
 */
export function sheenWeight(u: number, front: number): number {
  const d = (u - front) / SHEEN_BAND
  if (d >= 1) return 0
  const edge = smooth(1 - Math.min(1, Math.abs(d)))
  return d <= 0 ? Math.max(SHEEN_HOLD, edge) : edge
}

/** Brightness (0–1) of the figure's hairline frame: up quickly, then back to a faint hold. */
export function frameGlow(p: number): number {
  if (p <= 0) return 0
  if (p < 0.18) return smooth(p / 0.18)
  return 1 - 0.7 * smooth(clamp01((p - 0.18) / 0.5))
}
