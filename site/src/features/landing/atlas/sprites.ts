// Microbe cells drawn like phase-contrast micrographs: shaded bodies, no glow. Shapes keep
// realistic proportions (bacilli ~2.5:1 with rounded ends, dividing rods with a septum, cocci,
// diplococci, streptococcal chains, vibrios, rigid spirilla). Pre-rendered once per colour and
// shape, then stamped with drawImage.
import { BG, COLOR_COUNT, COLORS, mix } from './palette'

export const CELL_TYPES = [
  'rod',
  'coccus',
  'diplo',
  'strepto',
  'vibrio',
  'spiral',
  'divrod',
] as const
export type CellType = (typeof CELL_TYPES)[number]
/** Relative frequency of each shape. */
export const CELL_WEIGHTS = [0.42, 0.17, 0.12, 0.08, 0.09, 0.03, 0.09]
export const COCCUS = 1

/** Reference cell length (px) of the plain and the detailed sprite sets. */
export const REF = 16
export const REF_DETAIL = 46

function drawCell(
  g: CanvasRenderingContext2D,
  type: CellType,
  color: string,
  L: number,
  detail: boolean,
) {
  const body = color
  const edge = mix(color, BG, 0.45)
  const core = mix(color, '#ffffff', 0.22)
  const rim = mix(color, '#ffffff', 0.55)
  g.lineCap = 'round'
  g.lineJoin = 'round'
  const capsule = (x0: number, x1: number, w: number) => {
    const grad = g.createLinearGradient(0, -w / 2, 0, w / 2)
    grad.addColorStop(0, edge)
    grad.addColorStop(0.42, core)
    grad.addColorStop(0.7, body)
    grad.addColorStop(1, edge)
    g.fillStyle = grad
    g.beginPath()
    g.roundRect(x0, -w / 2, x1 - x0, w, w / 2)
    g.fill()
    if (detail) {
      g.strokeStyle = rim
      g.globalAlpha = 0.7
      g.lineWidth = L * 0.022
      g.stroke()
      // nucleoid
      g.globalAlpha = 0.25
      g.strokeStyle = mix(color, BG, 0.6)
      g.lineWidth = w * 0.22
      g.beginPath()
      g.moveTo(x0 + w * 0.7, 0)
      g.lineTo(x1 - w * 0.7, 0)
      g.stroke()
      g.globalAlpha = 1
    }
  }
  const ball = (cx: number, cy: number, r: number) => {
    const grad = g.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.1, cx, cy, r)
    grad.addColorStop(0, core)
    grad.addColorStop(0.65, body)
    grad.addColorStop(1, edge)
    g.fillStyle = grad
    g.beginPath()
    g.arc(cx, cy, r, 0, Math.PI * 2)
    g.fill()
    if (detail) {
      g.strokeStyle = rim
      g.globalAlpha = 0.7
      g.lineWidth = L * 0.02
      g.stroke()
      g.globalAlpha = 1
    }
  }
  switch (type) {
    case 'rod':
      capsule(-L / 2, L / 2, L * 0.4)
      break
    case 'divrod':
      capsule(-L * 0.62, L * 0.02, L * 0.38)
      capsule(-L * 0.02, L * 0.62, L * 0.38)
      break
    case 'coccus':
      ball(0, 0, L * 0.25)
      break
    case 'diplo':
      ball(-L * 0.2, 0, L * 0.215)
      ball(L * 0.2, 0, L * 0.215)
      break
    case 'strepto':
      for (let k = 0; k < 4; k++)
        ball(-L * 0.51 + k * L * 0.34, Math.sin(k * 1.3) * L * 0.04, L * 0.17)
      break
    case 'vibrio': {
      const R = L * 0.75
      const span = 0.85
      g.strokeStyle = body
      g.lineWidth = L * 0.34
      g.beginPath()
      g.arc(0, R * 0.85, R, -Math.PI / 2 - span / 2, -Math.PI / 2 + span / 2)
      g.stroke()
      g.strokeStyle = core
      g.lineWidth = L * 0.12
      g.beginPath()
      g.arc(0, R * 0.85 - L * 0.03, R, -Math.PI / 2 - span / 2.6, -Math.PI / 2 + span / 2.6)
      g.stroke()
      if (detail) {
        // single polar flagellum
        const ex = Math.sin(span / 2) * R + L * 0.05
        const ey = R * 0.85 - Math.cos(span / 2) * R
        g.strokeStyle = rim
        g.globalAlpha = 0.45
        g.lineWidth = L * 0.018
        g.beginPath()
        g.moveTo(ex, ey)
        g.bezierCurveTo(
          ex + L * 0.18,
          ey + L * 0.12,
          ex + L * 0.25,
          ey - L * 0.14,
          ex + L * 0.4,
          ey - L * 0.02,
        )
        g.stroke()
        g.globalAlpha = 1
      }
      break
    }
    case 'spiral': {
      // spirillum: rigid helix, about two turns
      const path = (amp: number) => {
        g.beginPath()
        for (let i = 0; i <= 48; i++) {
          const x = -L * 0.6 + (L * 1.2 * i) / 48
          const y = Math.sin((i / 48) * Math.PI * 4) * amp
          if (i) g.lineTo(x, y)
          else g.moveTo(x, y)
        }
      }
      g.strokeStyle = body
      g.lineWidth = L * 0.15
      path(L * 0.12)
      g.stroke()
      g.strokeStyle = core
      g.lineWidth = L * 0.05
      path(L * 0.12)
      g.stroke()
      break
    }
  }
}

export interface SpriteSet {
  /** `[type][colour]`; colour `i + COLOR_COUNT` is the highlighted variant. */
  sprites: (HTMLCanvasElement | null)[][]
  half: number
  ref: number
}

/** One sprite per shape and colour (plus highlighted variants); `keep` limits the colours. */
export function makeSprites(
  ref: number,
  detail: boolean,
  keep: (color: number) => boolean = () => true,
): SpriteSet {
  const size = Math.ceil(ref * 1.9)
  const sprites = CELL_TYPES.map((type) =>
    Array.from({ length: COLOR_COUNT * 2 }, (_, ci) => {
      const base = ci % COLOR_COUNT
      if (!keep(base)) return null
      const color = ci >= COLOR_COUNT ? mix(COLORS[base]!, '#ffffff', 0.45) : COLORS[base]!
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = size
      const g = canvas.getContext('2d')
      if (!g) return null
      g.translate(size / 2, size / 2)
      drawCell(g, type, color, ref, detail)
      return canvas
    }),
  )
  return { sprites, half: size / 2, ref }
}
