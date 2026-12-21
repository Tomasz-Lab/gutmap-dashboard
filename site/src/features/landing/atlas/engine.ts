// Canvas 2D engine of the landing's sample atlas (ADR 0011): camera with semantic zoom
// (countries → study colonies → one cell per sample), input, hit testing, the intro
// ("the atlas grows") and the frame loop. React owns the chrome around it (AtlasFigure.tsx)
// and hears about state changes through the callbacks.
import type { AtlasModel } from './model'
import { BG, C_HEALTH, COLOR_COUNT, INK, SUBTLE, mix } from './palette'
import {
  KM_PER_UNIT,
  LAT_MAX,
  LAT_MIN,
  formatLat,
  formatLon,
  latitudeOf,
  project,
} from '../../../lib/geo/projection'
import {
  INTRO,
  SP,
  buildScene,
  clamp01,
  countryAt,
  easeInOut,
  introTotals,
  smooth,
  type IntroTotals,
  type Scene,
} from './scene'
import { SHEEN_BAND, SHEEN_MS, frameGlow, sheenFront, sheenProgress, sheenWeight } from './sheen'
import { COCCUS, REF, REF_DETAIL, makeSprites, type SpriteSet } from './sprites'

export type Hit =
  { type: 'country'; id: number } | { type: 'colony'; id: number } | { type: 'sample'; id: number }

/** Zoom levels: 0 countries (×1–2.4), 1 studies (×2.4–16), 2 samples (×16–90). */
export type Level = 0 | 1 | 2

export interface AtlasCallbacks {
  /** Cumulative totals while the intro runs; `null` once it has ended (or was skipped). */
  onIntro?: (totals: IntroTotals | null) => void
  onLevel?: (level: Level) => void
  /** Hovered item and pointer position (canvas CSS px); `null` when nothing is hovered. */
  onHover?: (hit: Hit | null, x: number, y: number) => void
  onSelect?: (hit: Hit | null) => void
  /** The selected item was clicked again or Enter was pressed: open it in the dashboard. */
  onOpen?: (hit: Hit) => void
  /** The first frame was drawn. */
  onReady?: (atlas: SampleAtlas) => void
  /** The plot rectangle changed (canvas CSS px), for the chrome around it. */
  onLayout?: (scene: Scene) => void
}

export interface AtlasOptions extends AtlasCallbacks {
  reducedMotion: boolean
}

const ZMIN = 1
const ZMAX = 90
const HB = 44 // marginal histogram depth
const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace'
const SANS = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'
const FRAME = '#2a2d32'
const FRAME_LIT = '#d9d8d3'

/** Where the sheen starts: a sweep from the left edge, or a ring from the selection. */
export type SheenFrom = 'left' | 'selection'

/** The sheen in the current frame: band position and how to place a point along it. */
interface SheenFrame {
  p: number
  front: number
  /** Radial origin (canvas CSS px), or null for the left → right sweep. */
  ox: number | null
  oy: number
  /** Normalising length: plot width, or the distance to the farthest plot corner. */
  len: number
}

const same = (a: Hit | null, b: Hit | null) =>
  a != null && b != null && a.type === b.type && a.id === b.id

function ringPath(a: Float32Array, path: Path2D) {
  for (let i = 0; i < a.length; i += 2) {
    if (i) path.lineTo(a[i]!, a[i + 1]!)
    else path.moveTo(a[i]!, a[i + 1]!)
  }
  path.closePath()
}

function linesPath(lines: Float32Array[]) {
  const p = new Path2D()
  for (const a of lines)
    for (let i = 0; i < a.length; i += 2) {
      if (i) p.lineTo(a[i]!, a[i + 1]!)
      else p.moveTo(a[i]!, a[i + 1]!)
    }
  return p
}

const fmt = (n: number) => n.toLocaleString('en-US')

/** Draws a polyline up to fraction `f` of its vertices (pen-like line drawing). */
function partial(g: CanvasRenderingContext2D, a: Float32Array, f: number) {
  if (f <= 0) return
  const n = a.length / 2
  const m = f * (n - 1)
  const w = Math.floor(m)
  g.moveTo(a[0]!, a[1]!)
  for (let p = 1; p <= w; p++) g.lineTo(a[p * 2]!, a[p * 2 + 1]!)
  if (w < n - 1) {
    const r = m - w
    g.lineTo(
      a[w * 2]! + (a[w * 2 + 2]! - a[w * 2]!) * r,
      a[w * 2 + 1]! + (a[w * 2 + 3]! - a[w * 2 + 1]!) * r,
    )
  }
}

function niceLength(metresPerPx: number): [number, number] {
  const target = metresPerPx * 90
  const p = Math.pow(10, Math.floor(Math.log10(target)))
  const m = ([1, 2, 5, 10].find((k) => k * p >= target * 0.6) ?? 10) * p
  return [m, m / metresPerPx]
}

function formatLength(m: number) {
  if (m >= 1000) return `${fmt(Math.round(m / 1000))} km`
  return `${fmt(Math.round(m))} m`
}

export class SampleAtlas {
  readonly model: AtlasModel
  scene!: Scene
  private readonly canvas: HTMLCanvasElement
  private readonly ctx: CanvasRenderingContext2D
  private readonly opts: AtlasOptions
  private readonly reduced: boolean
  private readonly dpr: number
  private readonly spr: SpriteSet
  private readonly sprDetail: SpriteSet
  private paths: Path2D[] = []
  private borders = new Path2D()
  private grat30 = new Path2D()
  private grat10 = new Path2D()
  private outlinePath = new Path2D()

  // camera: V = current view, T = target (eased towards)
  private readonly V = { x: 0, y: 0, z: 1 }
  private readonly T = { x: 0, y: 0, z: 1 }
  private pcx = 0
  private pcy = 0

  private hover: Hit | null = null
  private selected: Hit | null = null
  private ctaHover = false
  private sheenT0 = -1
  private sheenOrigin: { x: number; y: number } | null = null
  private sheenNow: SheenFrame | null = null
  private frameNow = 0
  private introDone: boolean
  private introT0 = 0
  private introEndT = 0
  private tNow = 0
  private lastLevel = -1
  private lastIntroKey = ''
  private ready = false

  private raf = 0
  private last = 0
  private visible = true
  private dragging = false
  private down: { x: number; y: number; vx: number; vy: number } | null = null
  private readonly cleanups: (() => void)[] = []

  constructor(
    canvas: HTMLCanvasElement,
    ctx: CanvasRenderingContext2D,
    model: AtlasModel,
    opts: AtlasOptions,
  ) {
    this.canvas = canvas
    this.ctx = ctx
    this.model = model
    this.opts = opts
    this.reduced = opts.reducedMotion
    this.introDone = opts.reducedMotion
    this.dpr = Math.min(2, window.devicePixelRatio || 1)
    this.spr = makeSprites(REF, false)
    this.sprDetail = makeSprites(REF_DETAIL, true, (c) => c >= C_HEALTH)
    this.build()
    this.bindInput()
    this.introT0 = performance.now()
    this.last = this.introT0
    if (!this.introDone) this.emitIntro(0)
    else opts.onIntro?.(null)
    this.kick()
  }

  // ------------------------------------------------------------------ layout
  private build() {
    const rect = this.canvas.getBoundingClientRect()
    const w = Math.max(320, Math.round(rect.width))
    const h = Math.max(420, Math.round(rect.height))
    this.canvas.width = Math.round(w * this.dpr)
    this.canvas.height = Math.round(h * this.dpr)
    this.scene = buildScene(this.model, w, h)
    const { plot } = this.scene
    this.pcx = plot.x + plot.w / 2
    this.pcy = plot.y + plot.h / 2
    this.paths = this.scene.rings.map((rs) => {
      const p = new Path2D()
      for (const r of rs) ringPath(r, p)
      return p
    })
    this.borders = new Path2D()
    for (const p of this.paths) this.borders.addPath(p)
    this.grat30 = linesPath(this.scene.graticule30)
    this.grat10 = linesPath(this.scene.graticule10)
    this.outlinePath = linesPath([this.scene.outline])
    this.resetView(true)
    this.opts.onLayout?.(this.scene)
  }

  /** Re-lays out the scene for a new canvas size (ends the intro, keeps the selection). */
  resize() {
    this.build()
    this.finishIntro()
    if (this.selected) this.select(this.selected)
    this.kick()
  }

  // ------------------------------------------------------------------ camera
  private toSx = (wx: number) => (wx - this.V.x) * this.V.z + this.pcx
  private toSy = (wy: number) => (wy - this.V.y) * this.V.z + this.pcy
  private toWx = (sx: number, v = this.V) => (sx - this.pcx) / v.z + v.x
  private toWy = (sy: number, v = this.V) => (sy - this.pcy) / v.z + v.y

  private clampView(v: { x: number; y: number; z: number }) {
    const { map, plot } = this.scene
    v.z = Math.max(ZMIN, Math.min(ZMAX, v.z))
    const axes: ['x' | 'y', number, number, number][] = [
      ['x', map.x, map.w, plot.w / 2 / v.z],
      ['y', map.y, map.h, plot.h / 2 / v.z],
    ]
    for (const [a, lo0, len, half] of axes) {
      const lo = lo0 + half - 30 / v.z
      const hi = lo0 + len - half + 30 / v.z
      v[a] = lo > hi ? lo0 + len / 2 : Math.max(lo, Math.min(hi, v[a]))
    }
    return v
  }

  private resetView(instant = false) {
    Object.assign(this.T, { x: this.pcx, y: this.pcy, z: 1 })
    this.clampView(this.T)
    if (instant || this.reduced) Object.assign(this.V, this.T)
    this.kick()
  }

  private flyTo(x: number, y: number, z: number) {
    Object.assign(this.T, { x, y, z })
    this.clampView(this.T)
    if (this.reduced) Object.assign(this.V, this.T)
    this.kick()
  }

  private zoomAt(sx: number, sy: number, f: number, instant = false) {
    const base = instant ? this.V : this.T
    const wx = this.toWx(sx, base)
    const wy = this.toWy(sy, base)
    const z = Math.max(ZMIN, Math.min(ZMAX, base.z * f))
    this.T.z = z
    this.T.x = wx - (sx - this.pcx) / z
    this.T.y = wy - (sy - this.pcy) / z
    this.clampView(this.T)
    if (instant || this.reduced) Object.assign(this.V, this.T)
    this.kick()
  }

  get level(): Level {
    const z = this.V.z
    return z < 2.4 ? 0 : z < 16 ? 1 : 2
  }

  get isIntroRunning() {
    return !this.introDone
  }

  /** Zoom around the plot centre (the + / − buttons and keys). */
  zoomBy(f: number) {
    this.finishIntro()
    this.zoomAt(this.pcx, this.pcy, f)
  }

  reset() {
    this.finishIntro()
    this.select(null)
    this.resetView()
  }

  setCtaHover(on: boolean) {
    this.ctaHover = on
    this.kick()
  }

  /**
   * Plays the sheen (#173) and resolves when it has ended (on a timer, so a paused frame loop
   * cannot hold up the caller). Resolves at once, drawing nothing, under reduced motion or
   * when nobody can see the figure (tab hidden, off-screen, hidden on narrow screens).
   */
  sheen(from: SheenFrom = 'left'): Promise<void> {
    if (this.reduced || !this.visible || document.hidden) return Promise.resolve()
    this.finishIntro()
    this.sheenOrigin = from === 'selection' ? this.selectionPoint() : null
    this.sheenT0 = performance.now()
    this.kick()
    return new Promise((resolve) => window.setTimeout(resolve, SHEEN_MS))
  }

  /** Screen position (canvas CSS px, inside the plot) of the selection, if any. */
  private selectionPoint(): { x: number; y: number } | null {
    const hit = this.selected
    if (!hit) return null
    const { anchors, colonies, cells, plot } = this.scene
    let wx: number
    let wy: number
    if (hit.type === 'country') {
      wx = anchors[hit.id * 2]!
      wy = anchors[hit.id * 2 + 1]!
    } else if (hit.type === 'colony') {
      wx = colonies[hit.id]!.x
      wy = colonies[hit.id]!.y
    } else {
      wx = cells.x[hit.id]!
      wy = cells.y[hit.id]!
    }
    // the camera is flying there: place it where it will be
    const sx = (wx - this.T.x) * this.T.z + this.pcx
    const sy = (wy - this.T.y) * this.T.z + this.pcy
    return {
      x: Math.max(plot.x, Math.min(plot.x + plot.w, sx)),
      y: Math.max(plot.y, Math.min(plot.y + plot.h, sy)),
    }
  }

  /** The sheen state for this frame, or null when none is playing. */
  private sheenFrame(): SheenFrame | null {
    if (this.sheenT0 < 0) return null
    const p = sheenProgress(this.sheenT0, this.frameNow)
    const { plot } = this.scene
    const o = this.sheenOrigin
    if (!o) return { p, front: sheenFront(p), ox: null, oy: 0, len: plot.w }
    const len = Math.max(
      Math.hypot(o.x - plot.x, o.y - plot.y),
      Math.hypot(o.x - plot.x - plot.w, o.y - plot.y),
      Math.hypot(o.x - plot.x, o.y - plot.y - plot.h),
      Math.hypot(o.x - plot.x - plot.w, o.y - plot.y - plot.h),
    )
    return { p, front: sheenFront(p), ox: o.x, oy: o.y, len }
  }

  /** Highlight weight of the screen point (x, y) under the sheen `sh`. */
  private sheenAt(sh: SheenFrame, x: number, y: number): number {
    const u =
      sh.ox === null ? (x - this.scene.plot.x) / sh.len : Math.hypot(x - sh.ox, y - sh.oy) / sh.len
    return sheenWeight(u, sh.front)
  }

  /** The soft light band itself (normal blending, clipped to the plot by the caller). */
  private drawSheenBand(sh: SheenFrame) {
    const { ctx: g, dpr } = this
    const { plot } = this.scene
    const fade = 1 - clamp01((sh.front - 1) / SHEEN_BAND)
    if (fade <= 0) return
    const c = sh.front * sh.len
    const b = SHEEN_BAND * sh.len
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    const grad =
      sh.ox === null
        ? g.createLinearGradient(plot.x + c - b, 0, plot.x + c + b, 0)
        : g.createRadialGradient(sh.ox, sh.oy, Math.max(0, c - b), sh.ox, sh.oy, c + b)
    const a = 0.15 * fade
    grad.addColorStop(0, 'rgba(233,232,228,0)')
    grad.addColorStop(0.3, `rgba(233,232,228,${(a * 0.35).toFixed(3)})`)
    grad.addColorStop(0.5, `rgba(233,232,228,${a.toFixed(3)})`)
    grad.addColorStop(0.7, `rgba(233,232,228,${(a * 0.35).toFixed(3)})`)
    grad.addColorStop(1, 'rgba(233,232,228,0)')
    g.globalAlpha = 1
    g.fillStyle = grad
    g.fillRect(plot.x, plot.y, plot.w, plot.h)
  }

  // ------------------------------------------------------------------ selection
  /** Selects an item (flies to it unless `fly` is false) and tells React. */
  select(hit: Hit | null, fly = true) {
    this.finishIntro()
    this.selected = hit
    const { plot } = this.scene
    if (hit?.type === 'country' && fly && this.model.countries[hit.id]?.samples) {
      const b = hit.id * 4
      const bb = this.scene.bboxes
      const z = Math.max(
        3,
        Math.min(
          9,
          Math.min(
            (plot.w * 0.6) / (bb[b + 2]! - bb[b]! + 4),
            (plot.h * 0.7) / (bb[b + 3]! - bb[b + 1]! + 4),
          ),
        ),
      )
      this.flyTo((bb[b]! + bb[b + 2]!) / 2 + (plot.w * 0.1) / z, (bb[b + 1]! + bb[b + 3]!) / 2, z)
    } else if (hit?.type === 'colony' && fly) {
      const c = this.scene.colonies[hit.id]!
      const z = Math.max(20, Math.min(80, (plot.h * 0.36) / c.r))
      this.flyTo(c.x + (plot.w * 0.14) / z, c.y, z)
    }
    this.opts.onSelect?.(hit)
    this.kick()
  }

  /** Selects a country by ISO3 (the Go-to-country select). */
  selectCountry(iso3: string) {
    const k = this.model.countryIndex.get(iso3)
    if (k !== undefined) this.select({ type: 'country', id: k })
  }

  /** Selects the colony of `study` in country `k` (the inspector's study list). */
  selectColony(k: number, study: number) {
    const ci = this.scene.colonies.findIndex((c) => c.k === k && c.s === study)
    if (ci >= 0) this.select({ type: 'colony', id: ci })
  }

  // ------------------------------------------------------------------ hit testing
  private inPlot(x: number, y: number) {
    const { plot } = this.scene
    return x >= plot.x && x <= plot.x + plot.w && y >= plot.y && y <= plot.y + plot.h
  }

  hitTest(mx: number, my: number): Hit | null {
    if (!this.inPlot(mx, my)) return null
    const { scene, model } = this
    const wx = this.toWx(mx)
    const wy = this.toWy(my)
    const L = this.level
    const z = this.V.z
    if (L === 2) {
      let best = -1
      let bd = Math.max(SP * 0.7, 5 / z) ** 2
      const { x, y, colony } = scene.cells
      for (let i = 0; i < model.points.count; i++) {
        if (colony[i]! < 0) continue
        const d = (x[i]! - wx) ** 2 + (y[i]! - wy) ** 2
        if (d < bd) {
          bd = d
          best = i
        }
      }
      if (best >= 0) return { type: 'sample', id: best }
    }
    if (L >= 1) {
      for (let ci = 0; ci < scene.colonies.length; ci++) {
        const c = scene.colonies[ci]!
        if (Math.hypot(c.x - wx, c.y - wy) < c.r + 5 / z) return { type: 'colony', id: ci }
      }
    }
    let k = countryAt(scene, wx, wy)
    if (k < 0) {
      // small countries: snap to the nearest sampled anchor
      let bd = (12 / z) ** 2
      model.countries.forEach((c, i) => {
        if (!c.samples) return
        const d = (scene.anchors[i * 2]! - wx) ** 2 + (scene.anchors[i * 2 + 1]! - wy) ** 2
        if (d < bd) {
          bd = d
          k = i
        }
      })
    }
    return k >= 0 ? { type: 'country', id: k } : null
  }

  // ------------------------------------------------------------------ input
  private local(e: { clientX: number; clientY: number }) {
    const r = this.canvas.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }

  private on<K extends keyof HTMLElementEventMap>(
    type: K,
    fn: (e: HTMLElementEventMap[K]) => void,
    options?: AddEventListenerOptions,
  ) {
    this.canvas.addEventListener(type, fn, options)
    this.cleanups.push(() => this.canvas.removeEventListener(type, fn, options))
  }

  private setCursor(c: string) {
    this.canvas.style.cursor = c
  }

  private bindInput() {
    this.on('pointerdown', (e) => {
      if (!this.introDone) {
        this.finishIntro()
        return
      }
      this.down = { x: e.clientX, y: e.clientY, vx: this.V.x, vy: this.V.y }
      this.canvas.setPointerCapture?.(e.pointerId)
    })
    this.on('pointermove', (e) => {
      if (!this.introDone) return
      const p = this.local(e)
      if (this.down) {
        const dx = e.clientX - this.down.x
        const dy = e.clientY - this.down.y
        if (!this.dragging && Math.hypot(dx, dy) > 4) this.dragging = true
        if (this.dragging) {
          this.T.x = this.down.vx - dx / this.V.z
          this.T.y = this.down.vy - dy / this.V.z
          this.clampView(this.T)
          Object.assign(this.V, { x: this.T.x, y: this.T.y })
          this.setCursor('grabbing')
          this.opts.onHover?.(null, p.x, p.y)
          this.kick()
          return
        }
      }
      const h = this.hitTest(p.x, p.y)
      if (!same(h, this.hover)) {
        this.hover = h
        this.kick()
      }
      this.opts.onHover?.(h, p.x, p.y)
      this.setCursor(h ? 'pointer' : this.inPlot(p.x, p.y) ? 'grab' : '')
    })
    this.on('pointerup', (e) => {
      if (!this.down) return
      const wasDrag = this.dragging
      this.dragging = false
      this.down = null
      this.setCursor('grab')
      if (wasDrag) return
      const p = this.local(e)
      const h = this.hitTest(p.x, p.y)
      if (!h) {
        this.select(null)
        return
      }
      if (same(h, this.selected)) {
        this.opts.onOpen?.(h)
        return
      }
      this.select(h, !(h.type === 'country' && !this.model.countries[h.id]!.samples))
    })
    this.on('pointerleave', () => {
      this.hover = null
      this.opts.onHover?.(null, 0, 0)
      this.kick()
    })
    this.on('dblclick', (e) => {
      const p = this.local(e)
      this.zoomAt(p.x, p.y, 2.5)
    })
    this.on(
      'wheel',
      (e) => {
        const p = this.local(e)
        if (!this.inPlot(p.x, p.y)) return
        e.preventDefault()
        if (!this.introDone) {
          this.finishIntro()
          return
        }
        this.zoomAt(p.x, p.y, Math.exp(-e.deltaY * (e.ctrlKey ? 0.012 : 0.0022)), true)
        this.opts.onHover?.(null, p.x, p.y)
      },
      { passive: false },
    )
    this.on('keydown', (e) => {
      const step = 70 / this.V.z
      const { T } = this
      switch (e.key) {
        case 'ArrowLeft':
          this.flyTo(T.x - step, T.y, T.z)
          break
        case 'ArrowRight':
          this.flyTo(T.x + step, T.y, T.z)
          break
        case 'ArrowUp':
          this.flyTo(T.x, T.y - step, T.z)
          break
        case 'ArrowDown':
          this.flyTo(T.x, T.y + step, T.z)
          break
        case '+':
        case '=':
          this.zoomAt(this.pcx, this.pcy, 1.8)
          break
        case '-':
          this.zoomAt(this.pcx, this.pcy, 1 / 1.8)
          break
        case '0':
          this.resetView()
          break
        case 'Enter':
          if (!this.selected) return
          this.opts.onOpen?.(this.selected)
          break
        case 'Escape':
          if (!this.selected) return
          this.select(null)
          break
        default:
          return
      }
      this.finishIntro()
      e.preventDefault()
    })

    const onVisibility = () => {
      if (!document.hidden) {
        this.last = performance.now()
        this.kick()
      }
    }
    document.addEventListener('visibilitychange', onVisibility)
    this.cleanups.push(() => document.removeEventListener('visibilitychange', onVisibility))
    if (typeof IntersectionObserver === 'function') {
      const io = new IntersectionObserver(([entry]) => {
        this.visible = entry?.isIntersecting ?? true
        // Nobody watches an intro off-screen (or hidden on narrow screens): end it, so the
        // counters show the final numbers.
        if (!this.visible) this.finishIntro()
        if (this.visible) {
          this.last = performance.now()
          this.kick()
        }
      })
      io.observe(this.canvas)
      this.cleanups.push(() => io.disconnect())
    }
  }

  // ------------------------------------------------------------------ intro
  /** Ends the intro (skip button, click, wheel, key, or its end): final state, final counts. */
  finishIntro() {
    if (this.introDone) return
    this.introDone = true
    this.introEndT = this.tNow
    this.opts.onIntro?.(null)
    this.kick()
  }

  private emitIntro(t: number) {
    const totals = introTotals(this.model, this.scene.intro, t)
    const key = `${Math.round(totals.samples)}|${totals.countries}|${totals.studies}|${Math.round((totals.bases ?? 0) / 1e11)}`
    if (key === this.lastIntroKey) return
    this.lastIntroKey = key
    this.opts.onIntro?.(totals)
  }

  // ------------------------------------------------------------------ frame loop
  private kick = () => {
    if (!this.raf) this.raf = requestAnimationFrame(this.frame)
  }

  private frame = (now: number) => {
    this.raf = 0
    this.frameNow = now
    const dt = Math.min(50, now - this.last)
    this.last = now
    const t = (this.tNow = this.reduced ? 0 : (now - this.introT0) / 1000)
    if (!this.introDone && t > INTRO.end) this.finishIntro()
    if (!this.introDone) this.emitIntro(t)

    // camera easing
    const { V, T } = this
    const a = 1 - Math.pow(0.82, dt / 16.7)
    let moving = false
    if (
      Math.abs(Math.log(T.z / V.z)) > 1e-4 ||
      Math.abs(T.x - V.x) * V.z > 0.05 ||
      Math.abs(T.y - V.y) * V.z > 0.05
    ) {
      V.z = Math.exp(Math.log(V.z) + (Math.log(T.z) - Math.log(V.z)) * a)
      V.x += (T.x - V.x) * a
      V.y += (T.y - V.y) * a
      moving = true
    }
    this.render(t)
    if (!this.ready) {
      this.ready = true
      this.opts.onReady?.(this)
    }
    const L = this.level
    if (L !== this.lastLevel) {
      this.lastLevel = L
      this.opts.onLevel?.(L)
    }
    // Reduced motion: frames only while the camera moves. Otherwise run while visible.
    if ((!this.reduced || moving) && !document.hidden && this.visible)
      this.raf = requestAnimationFrame(this.frame)
  }

  destroy() {
    cancelAnimationFrame(this.raf)
    this.raf = 0
    for (const c of this.cleanups.splice(0)) c()
  }

  // ------------------------------------------------------------------ render
  private render(t: number) {
    const { ctx: g, dpr, V } = this
    const { plot } = this.scene
    const intro = !this.introDone
    const z = V.z
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.clearRect(0, 0, this.scene.width, this.scene.height)
    const chromeA = intro ? clamp01((t - 0.25) / 0.7) : 1
    this.sheenNow = this.sheenFrame()

    g.save()
    g.beginPath()
    g.rect(plot.x, plot.y, plot.w, plot.h)
    g.clip()

    // world-coordinate layers
    g.setTransform(dpr * z, 0, 0, dpr * z, dpr * (this.pcx - V.x * z), dpr * (this.pcy - V.y * z))
    if (intro) this.drawIntroLines(t)
    else {
      g.lineWidth = 1 / z
      g.strokeStyle = 'rgba(233,232,228,0.07)'
      g.stroke(z > 3 ? this.grat10 : this.grat30)
      g.strokeStyle = 'rgba(233,232,228,0.14)'
      g.stroke(this.outlinePath)
      g.strokeStyle = `rgba(160,165,172,${0.12 + 0.45 * clamp01((z - 1.3) / 1.5)})`
      g.lineWidth = 0.7 / z
      g.stroke(this.borders)
    }
    const hk = this.hover?.type === 'country' ? this.hover.id : -1
    const sk = this.selected?.type === 'country' ? this.selected.id : -1
    g.lineWidth = 1.3 / z
    if (sk >= 0) {
      g.strokeStyle = 'rgba(233,232,228,0.9)'
      g.stroke(this.paths[sk]!)
    }
    if (hk >= 0 && hk !== sk) {
      g.strokeStyle = 'rgba(233,232,228,0.55)'
      g.stroke(this.paths[hk]!)
    }
    g.globalAlpha = 1

    this.drawLand(t, intro, hk)
    if (intro) this.drawStudyMarks(t)
    const sa = intro ? 0 : clamp01((z - 1.9) / 1.3)
    if (sa > 0) this.drawSamples(t, sa)
    if (this.sheenNow) this.drawSheenBand(this.sheenNow)

    g.restore()
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    this.drawFrame(chromeA)
    this.drawScaleBar()
    this.drawHistograms(chromeA, intro ? t : Infinity)
    if (intro) this.drawIntroInset(t)
    if (sa > 0) this.drawColonyLabels(sa)
    if (!intro && z >= 1.4) this.drawCountryLabels(clamp01((z - 1.4) / 0.6))
  }

  private drawLand(t: number, intro: boolean, hk: number) {
    const { ctx: g, dpr, V } = this
    const { land, plot } = this.scene
    const countries = this.model.countries
    const z = V.z
    const L = this.level
    const landA = intro ? 1 : 1 - 0.72 * clamp01((z - 2) / 2.5)
    const sizeF = Math.min(1.5, Math.pow(z, 0.22))
    // still during the intro; the slow drift of the world view blends in afterwards
    const settle = intro ? 0 : smooth(clamp01((t - this.introEndT) / 1.5))
    const amp = this.reduced ? 0 : (0.35 / Math.sqrt(z)) * settle
    const rotA = this.reduced ? 0 : 0.18 * settle
    const xMin = plot.x - 12
    const xMax = plot.x + plot.w + 12
    const yMin = plot.y - 12
    const yMax = plot.y + plot.h + 12
    const selK = this.selected?.type === 'country' && L === 0 ? this.selected.id : -2
    const { sprites, half } = this.spr
    const sh = intro ? null : this.sheenNow
    let curA = -1
    for (let i = 0; i < land.n; i++) {
      const k = land.country[i]!
      const sampled = countries[k]!.samples > 0
      let al = landA
      if (intro) {
        const f = clamp01((t - land.appear[i]!) / (sampled ? INTRO.fade : 0.6))
        if (f <= 0) continue
        al = smooth(f)
      }
      const ph = land.phase[i]!
      let x = land.x[i]!
      let y = land.y[i]!
      if (amp) {
        x += Math.sin(t * 0.5 + ph) * amp + Math.sin(t * 1.3 + ph * 2.3) * amp * 0.5
        y += Math.cos(t * 0.45 + ph * 1.7) * amp + Math.cos(t * 1.1 + ph * 2) * amp * 0.5
      }
      x = (x - V.x) * z + this.pcx
      y = (y - V.y) * z + this.pcy
      if (x < xMin || x > xMax || y < yMin || y > yMax) continue
      let col = land.color[i]!
      if (!intro) {
        if (this.ctaHover) {
          if (!sampled && i % 3 !== 0) continue
        } else if (k === hk || k === selK) col += COLOR_COUNT
      }
      if (al !== curA) g.globalAlpha = curA = al
      const a = land.angle[i]! + (rotA ? Math.sin(t * 0.12 + ph) * rotA : 0)
      const sc = (land.size[i]! * sizeF * dpr) / REF
      const c = Math.cos(a) * sc
      const sn = Math.sin(a) * sc
      g.setTransform(c, sn, -sn, c, x * dpr, y * dpr)
      const img = sprites[land.type[i]!]![col]
      if (img) g.drawImage(img, -half, -half)
      if (sh && col < COLOR_COUNT) {
        // the sheen: the lighter variant of the same cell on top, as strong as the band
        const w = this.sheenAt(sh, x, y)
        const lit = w > 0.01 ? sprites[land.type[i]!]![col + COLOR_COUNT] : null
        if (lit) {
          g.globalAlpha = curA =
            Math.min(1, Math.max(al, 0.6) * (0.4 + 0.9 * w)) * Math.min(1, 1.6 * w)
          g.drawImage(lit, -half, -half)
        }
      }
    }
    g.globalAlpha = 1
  }

  private drawIntroLines(t: number) {
    const g = this.ctx
    const { scene } = this
    const z = this.V.z
    g.lineWidth = 1 / z
    g.strokeStyle = 'rgba(233,232,228,0.14)'
    g.beginPath()
    partial(g, scene.outline, easeInOut(clamp01((t - INTRO.grat0) / 1.1)))
    g.stroke()
    g.strokeStyle = 'rgba(233,232,228,0.07)'
    g.beginPath()
    scene.graticule30.forEach((a, j) =>
      partial(
        g,
        a,
        easeInOut(clamp01((t - INTRO.grat0 - 0.1 - j * INTRO.gratStagger) / INTRO.gratDur)),
      ),
    )
    g.stroke()
    // coastlines traced west to east, a little darker than the final ink first
    const ink = 0.12 + 0.16 * (1 - smooth(clamp01((t - INTRO.s0) / (INTRO.end - INTRO.s0))))
    g.strokeStyle = `rgba(160,165,172,${ink})`
    g.lineWidth = 0.7 / z
    g.beginPath()
    scene.rings.forEach((rs, k) => {
      const st =
        INTRO.coast0 + ((scene.bboxes[k * 4]! - scene.map.x) / scene.map.w) * INTRO.coastSweep
      const f = easeInOut(clamp01((t - st) / INTRO.coastDur))
      if (f > 0) for (const r of rs) partial(g, r, f)
    })
    g.stroke()
  }

  /** Intro: a still hairline ring marks where each study's samples land, then fades. */
  private drawStudyMarks(t: number) {
    const { ctx: g, dpr } = this
    const { intro, colonies } = this.scene
    const z = this.V.z
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.strokeStyle = INK
    g.lineWidth = 1
    for (const s of intro.order) {
      const age = t - intro.start[s]!
      if (age < 0 || age > 1.0) continue
      g.globalAlpha = 0.55 * (age < 0.2 ? smooth(age / 0.2) : 1 - smooth((age - 0.2) / 0.8))
      for (const ci of intro.colonies[s]!) {
        const c = colonies[ci]!
        g.beginPath()
        g.arc(this.toSx(c.x), this.toSy(c.y), Math.max(5, c.r * z + 4), 0, Math.PI * 2)
        g.stroke()
      }
    }
    g.globalAlpha = 1
  }

  private drawSamples(t: number, sa: number) {
    const { ctx: g, dpr, V } = this
    const { cells, plot } = this.scene
    const z = V.z
    const scr = Math.max(1.5, Math.min(30, SP * 0.95 * z))
    const set = scr > 9 ? this.sprDetail : this.spr
    const amp = this.reduced ? 0 : SP * 0.07
    const hs = this.hover?.type === 'sample' ? this.hover.id : -1
    const hc =
      this.hover?.type === 'colony'
        ? this.hover.id
        : this.selected?.type === 'colony'
          ? this.selected.id
          : -1
    const sel = this.selected?.type === 'sample' ? this.selected.id : -1
    const sh = this.sheenNow
    const xMin = this.toWx(plot.x - 20)
    const xMax = this.toWx(plot.x + plot.w + 20)
    const yMin = this.toWy(plot.y - 20)
    const yMax = this.toWy(plot.y + plot.h + 20)
    g.globalAlpha = sa
    for (let i = 0; i < this.model.points.count; i++) {
      const colony = cells.colony[i]!
      if (colony < 0) continue
      const ph = cells.phase[i]!
      const wx = cells.x[i]! + Math.sin(t * 0.7 + ph) * amp + Math.sin(t * 1.7 + ph * 2) * amp * 0.4
      const wy =
        cells.y[i]! + Math.cos(t * 0.6 + ph * 1.3) * amp + Math.cos(t * 1.5 + ph * 3) * amp * 0.4
      if (wx < xMin || wx > xMax || wy < yMin || wy > yMax) continue
      let col = cells.color[i]!
      if (i === hs || i === sel || colony === hc) col += COLOR_COUNT
      const a = cells.angle[i]! + (this.reduced ? 0 : Math.sin(t * 0.1 + ph) * 0.25)
      const sz = scr * (cells.type[i] === COCCUS ? 0.8 : 1) * (i === hs ? 1.25 : 1)
      const sc = (sz * dpr) / set.ref
      const c = Math.cos(a) * sc
      const sn = Math.sin(a) * sc
      g.setTransform(
        c,
        sn,
        -sn,
        c,
        ((wx - V.x) * z + this.pcx) * dpr,
        ((wy - V.y) * z + this.pcy) * dpr,
      )
      const img = set.sprites[cells.type[i]!]![col]
      if (img) g.drawImage(img, -set.half, -set.half)
      if (sh && col < COLOR_COUNT) {
        const w = this.sheenAt(sh, (wx - V.x) * z + this.pcx, (wy - V.y) * z + this.pcy)
        const lit = w > 0.01 ? set.sprites[cells.type[i]!]![col + COLOR_COUNT] : null
        if (lit) {
          g.globalAlpha = sa * w
          g.drawImage(lit, -set.half, -set.half)
          g.globalAlpha = sa
        }
      }
    }
    g.globalAlpha = 1
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    for (const i of [hs, sel]) {
      if (i < 0) continue
      g.strokeStyle = 'rgba(233,232,228,0.9)'
      g.lineWidth = 1
      g.beginPath()
      g.arc(this.toSx(cells.x[i]!), this.toSy(cells.y[i]!), scr * 0.9 + 4, 0, Math.PI * 2)
      g.stroke()
    }
  }

  private clipToPlot() {
    const { plot } = this.scene
    this.ctx.save()
    this.ctx.beginPath()
    this.ctx.rect(plot.x, plot.y, plot.w, plot.h)
    this.ctx.clip()
  }

  private drawColonyLabels(sa: number) {
    const g = this.ctx
    const { colonies, plot } = this.scene
    const z = this.V.z
    this.clipToPlot()
    const hc = this.hover?.type === 'colony' ? this.hover.id : -1
    const sc = this.selected?.type === 'colony' ? this.selected.id : -1
    const boxes: [number, number, number, number][] = []
    const order = colonies
      .map((_, i) => i)
      .sort((a, b) => colonies[b]!.samples - colonies[a]!.samples)
    for (const ci of order) {
      const c = colonies[ci]!
      const x = this.toSx(c.x)
      const y = this.toSy(c.y)
      const r = c.r * z
      if (x + r < plot.x || x - r > plot.x + plot.w || y + r < plot.y || y - r > plot.y + plot.h)
        continue
      const strong = ci === hc || ci === sc
      g.globalAlpha = sa
      g.strokeStyle = strong ? 'rgba(233,232,228,0.85)' : 'rgba(233,232,228,0.22)'
      g.lineWidth = 1
      g.setLineDash(strong ? [] : [2, 3])
      g.beginPath()
      g.arc(x, y, r + 4, 0, Math.PI * 2)
      g.stroke()
      g.setLineDash([])
      if (r < 9 && !strong) continue
      const label = this.model.studies[c.s]!.accession
      g.font = `500 11px ${MONO}`
      const w = Math.max(g.measureText(label).width, 50)
      const lx = x + (r + 4) * 0.72 + 6
      const ly = y - (r + 4) * 0.72 - 6
      const box: [number, number, number, number] = [lx, ly - 24, lx + w + 4, ly + 2]
      if (
        !strong &&
        boxes.some((b) => !(box[2] < b[0] || box[0] > b[2] || box[3] < b[1] || box[1] > b[3]))
      )
        continue
      boxes.push(box)
      g.strokeStyle = strong ? 'rgba(233,232,228,0.8)' : 'rgba(233,232,228,0.35)'
      g.beginPath()
      g.moveTo(x + (r + 4) * 0.707, y - (r + 4) * 0.707)
      g.lineTo(lx - 2, ly + 2)
      g.stroke()
      g.fillStyle = 'rgba(15,16,18,0.78)'
      g.fillRect(lx - 3, ly - 22, w + 8, 29)
      g.fillStyle = strong ? '#ffffff' : '#d4d3ce'
      g.fillText(label, lx, ly - 10)
      g.fillStyle = '#8f949a'
      g.font = `11px ${MONO}`
      g.fillText(`n = ${fmt(c.samples)}`, lx, ly + 3)
    }
    g.restore()
    g.globalAlpha = 1
  }

  private drawCountryLabels(a: number) {
    const g = this.ctx
    const { plot, bboxes, anchors } = this.scene
    const L = this.level
    this.clipToPlot()
    g.globalAlpha = a * (L === 2 ? 0.6 : 1)
    g.font = `600 12px ${SANS}`
    g.textAlign = 'center'
    const boxes: number[][] = []
    this.model.countries.forEach((c, k) => {
      if (!c.samples) return
      const x = this.toSx((bboxes[k * 4]! + bboxes[k * 4 + 2]!) / 2)
      const y = L === 0 ? this.toSy(anchors[k * 2 + 1]!) - 8 : this.toSy(bboxes[k * 4 + 1]!) - 10
      if (x < plot.x || x > plot.x + plot.w || y < plot.y + 10 || y > plot.y + plot.h) return
      const w = g.measureText(c.name).width
      const box = [x - w / 2 - 3, y - 11, x + w / 2 + 3, y + 3]
      if (
        boxes.some(
          (o) => !(box[2]! < o[0]! || box[0]! > o[2]! || box[3]! < o[1]! || box[1]! > o[3]!),
        )
      )
        return
      boxes.push(box)
      g.fillStyle = 'rgba(15,16,18,0.7)'
      g.fillRect(box[0]!, box[1]!, box[2]! - box[0]!, box[3]! - box[1]!)
      g.fillStyle = INK
      g.fillText(c.name, x, y)
    })
    g.restore()
    g.textAlign = 'start'
  }

  private drawFrame(a: number) {
    const g = this.ctx
    const { plot, map, scale } = this.scene
    g.globalAlpha = 1
    const glow = this.sheenNow ? frameGlow(this.sheenNow.p) : 0
    g.strokeStyle = glow > 0 ? mix(FRAME, FRAME_LIT, glow) : FRAME
    g.lineWidth = 1
    g.strokeRect(plot.x + 0.5, plot.y + 0.5, plot.w - 1, plot.h - 1)
    if (a <= 0) return
    g.globalAlpha = a
    g.font = `10px ${MONO}`
    g.fillStyle = SUBTLE
    g.strokeStyle = '#4a4e55'
    const step = this.V.z > 3 ? 10 : 30
    const yTop = project(0, LAT_MAX)[1]
    // longitude ticks on the top edge (meridians curve: evaluate at the latitude of the edge)
    const topLat = Math.max(
      LAT_MIN,
      Math.min(LAT_MAX, latitudeOf((map.y + yTop * scale - this.toWy(plot.y)) / scale)),
    )
    const ox = map.x + map.w / 2
    g.textAlign = 'center'
    let lastX = -1e9
    for (let lon = -180; lon <= 180; lon += step) {
      const x = this.toSx(ox + project(lon, topLat)[0] * scale)
      if (x < plot.x + 4 || x > plot.x + plot.w - 4 || x - lastX < 38) continue
      lastX = x
      g.beginPath()
      g.moveTo(x, plot.y)
      g.lineTo(x, plot.y - 5)
      g.stroke()
      g.fillText(formatLon(lon), x, plot.y - 9)
    }
    g.textAlign = 'right'
    for (let lat = -60; lat <= 80; lat += step) {
      const y = this.toSy(map.y + (yTop - project(0, lat)[1]) * scale)
      if (y < plot.y + 6 || y > plot.y + plot.h - 6) continue
      g.beginPath()
      g.moveTo(plot.x, y)
      g.lineTo(plot.x - 5, y)
      g.stroke()
      g.fillText(formatLat(lat), plot.x - 8, y + 3.5)
    }
    g.textAlign = 'start'
    g.globalAlpha = 1
  }

  private drawScaleBar() {
    const g = this.ctx
    const { plot, scale } = this.scene
    const [m, len] = niceLength((KM_PER_UNIT * 1000) / (scale * this.V.z))
    const x = plot.x + 16
    const y = plot.y + plot.h - 18
    g.fillStyle = 'rgba(15,16,18,0.75)'
    g.fillRect(x - 8, y - 22, len + 70, 32)
    g.strokeStyle = INK
    g.lineWidth = 1
    g.beginPath()
    g.moveTo(x, y - 4)
    g.lineTo(x, y)
    g.lineTo(x + len, y)
    g.lineTo(x + len, y - 4)
    g.moveTo(x + len / 2, y)
    g.lineTo(x + len / 2, y - 2.5)
    g.stroke()
    g.font = `10.5px ${MONO}`
    g.fillStyle = INK
    g.fillText(formatLength(m), x, y - 9)
    g.fillStyle = SUBTLE
    g.fillText(`×${this.V.z.toFixed(1)}`, x + len + 10, y + 1)
  }

  /** Marginal histograms: drawn samples by screen x (below) and y (right) in the view. */
  private drawHistograms(a: number, tCut: number) {
    if (a <= 0) return
    const g = this.ctx
    const { plot, cells, colonies, intro } = this.scene
    const { points } = this.model
    g.globalAlpha = a
    const bw = 4
    const nx = Math.floor(plot.w / bw)
    const ny = Math.floor(plot.h / bw)
    const hxs = new Float32Array(nx)
    const hys = new Float32Array(ny)
    const hxh = new Float32Array(nx)
    const hyh = new Float32Array(ny)
    const hk =
      this.hover?.type === 'country'
        ? this.hover.id
        : this.selected?.type === 'country'
          ? this.selected.id
          : -1
    let inView = 0
    for (let i = 0; i < points.count; i++) {
      const ci = cells.colony[i]!
      if (ci < 0 || intro.start[points.study[i]!]! + INTRO.fade * 0.5 > tCut) continue
      const x = this.toSx(cells.x[i]!)
      const y = this.toSy(cells.y[i]!)
      if (x < plot.x || x >= plot.x + plot.w || y < plot.y || y >= plot.y + plot.h) continue
      inView++
      const bx = Math.floor((x - plot.x) / bw)
      const by = Math.floor((y - plot.y) / bw)
      hxs[bx]!++
      hys[by]!++
      if (colonies[ci]!.k === hk) {
        hxh[bx]!++
        hyh[by]!++
      }
    }
    const mx = Math.max(1, ...hxs)
    const my = Math.max(1, ...hys)
    const top = plot.y + plot.h + 8
    const left = plot.x + plot.w + 8
    const bars = (hx: Float32Array, hy: Float32Array) => {
      for (let i = 0; i < nx; i++)
        if (hx[i]) g.fillRect(plot.x + i * bw + 0.5, top, bw - 1, Math.max(1, (hx[i]! / mx) * HB))
      for (let i = 0; i < ny; i++)
        if (hy[i]) g.fillRect(left, plot.y + i * bw + 0.5, Math.max(1, (hy[i]! / my) * HB), bw - 1)
    }
    g.fillStyle = '#5a5f67'
    bars(hxs, hys)
    g.fillStyle = INK
    bars(hxh, hyh)
    g.strokeStyle = '#2a2d32'
    g.beginPath()
    g.moveTo(plot.x, top - 0.5)
    g.lineTo(plot.x + plot.w, top - 0.5)
    g.moveTo(left - 0.5, plot.y)
    g.lineTo(left - 0.5, plot.y + plot.h)
    g.stroke()
    g.font = `10px ${MONO}`
    g.fillStyle = SUBTLE
    g.textAlign = 'right'
    const shown = this.model.capped ? 'sample cells in view' : 'samples in view'
    g.fillText(`${shown}: ${fmt(inView)} · marginal distributions`, plot.x + plot.w, top + HB + 14)
    g.textAlign = 'start'
    g.globalAlpha = 1
  }

  /** Intro inset: publication-year readout and cumulative samples by year (step chart). */
  private drawIntroInset(t: number) {
    const a =
      smooth(clamp01((t - INTRO.inset0) / 0.4)) * (1 - smooth(clamp01((t - INTRO.insetOut) / 0.4)))
    if (a <= 0) return
    const g = this.ctx
    const { plot, intro } = this.scene
    const { studies, totals } = this.model
    const yearMin = intro.yearMin ?? 0
    const yearMax = intro.yearMax ?? 0
    const w = 200
    const h = 132
    const x = plot.x + 16
    const y = plot.y + plot.h - 54 - h
    g.globalAlpha = a
    g.fillStyle = 'rgba(15,16,18,0.86)'
    g.fillRect(x, y, w, h)
    g.strokeStyle = '#2a2d32'
    g.lineWidth = 1
    g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1)
    let lastS = -1
    let nIn = 0
    let nNR = 0
    for (const s of intro.order)
      if (t >= intro.start[s]!) {
        lastS = s
        nIn++
        if (studies[s]!.pub_year == null) nNR++
      }
    const yr = lastS < 0 ? yearMin : (studies[lastS]!.pub_year ?? yearMax)
    g.font = `500 10px ${MONO}`
    g.fillStyle = SUBTLE
    g.fillText('PUBLICATION YEAR', x + 10, y + 16)
    g.fillText(
      `${nIn} of ${studies.length} studies${nNR ? ` · ${nNR} year n.r.` : ''}`,
      x + 10,
      y + 52,
    )
    g.font = `15px ${MONO}`
    g.fillStyle = INK
    g.fillText(intro.yearMin == null ? 'year not reported' : `${yearMin} → ${yr}`, x + 10, y + 36)
    // step chart
    const cx0 = x + 34
    const cx1 = x + w - 12
    const cy0 = y + 64
    const cy1 = y + h - 22
    const xNR = cx1 - 4
    const xYr = (v: number) =>
      cx0 + ((v - yearMin) / Math.max(1, yearMax - yearMin)) * (xNR - (intro.noYear ? 34 : 4) - cx0)
    const total = Math.max(1, totals.samples)
    const yN = (v: number) => cy1 - (v / total) * (cy1 - cy0)
    g.strokeStyle = '#3a3e44'
    g.beginPath()
    g.moveTo(cx0, cy0)
    g.lineTo(cx0, cy1)
    g.lineTo(cx1, cy1)
    g.stroke()
    g.font = `9.5px ${MONO}`
    g.fillStyle = SUBTLE
    g.textAlign = 'right'
    g.fillText(fmt(totals.samples), cx0 - 4, cy0 + 4)
    g.fillText('0', cx0 - 4, cy1 + 1)
    g.textAlign = 'center'
    if (intro.yearMin != null) {
      g.fillText(String(yearMin), xYr(yearMin), cy1 + 12)
      g.fillText(String(yearMax), xYr(yearMax), cy1 + 12)
    }
    if (intro.noYear) g.fillText('n.r.', xNR, cy1 + 12)
    g.textAlign = 'start'
    g.setLineDash([1, 2])
    g.beginPath()
    g.moveTo(cx0, cy0 + 0.5)
    g.lineTo(cx1, cy0 + 0.5)
    g.stroke()
    g.setLineDash([])
    let cum = 0
    let px = cx0
    let py = cy1
    g.beginPath()
    g.moveTo(px, py)
    for (const s of intro.order) {
      const f = clamp01((t - intro.start[s]!) / INTRO.fade)
      if (f <= 0) break
      const st = studies[s]!
      const sx = st.pub_year == null ? xNR : xYr(st.pub_year)
      g.lineTo(sx, yN(cum))
      cum += st.samples * f
      g.lineTo(sx, yN(cum))
      px = sx
      py = yN(cum)
    }
    g.strokeStyle = INK
    g.lineWidth = 1.2
    g.stroke()
    if (cum > 0) {
      g.fillStyle = INK
      g.beginPath()
      g.arc(px, py, 2, 0, Math.PI * 2)
      g.fill()
    }
    g.fillStyle = SUBTLE
    g.font = `9.5px ${MONO}`
    g.fillText('cumulative samples', cx0 + 6, cy0 + 12)
    g.globalAlpha = 1
    g.lineWidth = 1
  }
}

/** The background colour the figure is drawn on (for the CSS). */
export const ATLAS_BACKGROUND = BG

/**
 * Creates the atlas on `canvas`, or returns `null` when Canvas 2D is not available (e.g. in
 * jsdom); the landing then shows its numbers and country index without the figure.
 */
export function createSampleAtlas(
  canvas: HTMLCanvasElement,
  model: AtlasModel,
  opts: AtlasOptions,
): SampleAtlas | null {
  if (typeof Path2D !== 'function') return null
  let ctx: CanvasRenderingContext2D | null = null
  try {
    ctx = canvas.getContext('2d')
  } catch {
    return null
  }
  if (!ctx) return null
  return new SampleAtlas(canvas, ctx, model, opts)
}
