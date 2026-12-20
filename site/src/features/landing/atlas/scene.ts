// The atlas laid out for one canvas size: plot rectangle, projected rings, land cells,
// study colonies, sample cells and the intro schedule. Pure (typed arrays, no DOM), rebuilt
// on resize; deterministic (seeded), so the same data always give the same picture.
//
// World coordinates = canvas CSS pixels of the map at the default view (zoom 1).
import type { AtlasModel } from './model'
import { C_HEALTH, C_LAND, C_VIRIDIS, N_LEVELS } from './palette'
import { LAT_MAX, LAT_MIN, project } from './projection'
import { CELL_WEIGHTS, COCCUS } from './sprites'

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

/** Space left of the plot for latitude labels, and right of it for the marginal histogram. */
export const PLOT_LEFT = 56
export const PLOT_RIGHT = 100

/** Intro timeline ("the atlas grows"), in seconds. */
export const INTRO = {
  grat0: 0.0,
  gratStagger: 0.035,
  gratDur: 0.55,
  coast0: 0.45,
  coastSweep: 0.75,
  coastDur: 0.8,
  base0: 1.35,
  s0: 1.9,
  s1: 4.05,
  fade: 0.45,
  inset0: 1.45,
  insetOut: 4.6,
  end: 5.0,
} as const

/** World-unit spacing of sample cells in a colony (phyllotaxis). */
export const SP = 0.3
const PHY = SP * 0.56

export interface LandCells {
  n: number
  x: Float32Array
  y: Float32Array
  angle: Float32Array
  size: Float32Array
  phase: Float32Array
  /** Intro: time at which the cell fades in. */
  appear: Float32Array
  type: Uint8Array
  color: Uint8Array
  country: Int32Array
}

export interface Colony {
  /** Country index. */
  k: number
  /** Study index. */
  s: number
  /** Samples of this study in this country (full count). */
  samples: number
  x: number
  y: number
  r: number
  /** Point indices drawn in this colony. */
  points: number[]
}

export interface SampleCells {
  x: Float32Array
  y: Float32Array
  angle: Float32Array
  phase: Float32Array
  type: Uint8Array
  color: Uint8Array
  /** Colony index, -1 when the point is not drawn (unknown country or study). */
  colony: Int32Array
}

export interface IntroSchedule {
  /** Study indices in order of publication year (no year last). */
  order: number[]
  /** Start time of each study. */
  start: Float32Array
  slot: number
  /** Colonies of each study. */
  colonies: number[][]
  yearMin: number | null
  yearMax: number | null
  noYear: number
}

export interface Scene {
  width: number
  height: number
  plot: Rect
  /** Projected units → world px. */
  scale: number
  map: Rect
  /** World x of longitude 0 and world y of projected y = 0. */
  ox: number
  oy: number
  /** Per country: rings as flat [x0, y0, x1, y1, …] world coordinates. */
  rings: Float32Array[][]
  /** Per country: [x0, y0, x1, y1]. */
  bboxes: Float32Array
  /** Per country: label anchor in world coordinates. */
  anchors: Float32Array
  graticule30: Float32Array[]
  graticule10: Float32Array[]
  outline: Float32Array
  land: LandCells
  colonies: Colony[]
  cells: SampleCells
  intro: IntroSchedule
}

/** Linear congruential generator (deterministic per seed). */
export function rng(seed: number) {
  let s = seed >>> 0
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296
}

function pickType(rand: () => number): number {
  let r = rand()
  for (let i = 0; i < CELL_WEIGHTS.length; i++) if ((r -= CELL_WEIGHTS[i]!) < 0) return i
  return 0
}

/** Plot rectangle for a canvas of `width` × `height` CSS px (the prototype's proportions). */
export function plotRect(width: number, height: number): Rect {
  const aspect =
    (project(180, 0)[0] - project(-180, 0)[0]) / (project(0, LAT_MAX)[1] - project(0, LAT_MIN)[1])
  const w = Math.max(160, width - PLOT_LEFT - PLOT_RIGHT)
  const h = Math.max(100, Math.round(Math.min(w / aspect + 24, height - 300)))
  return { x: PLOT_LEFT, y: Math.max(96, Math.round((height - (h + 230)) / 2 + 40)), w, h }
}

export function inRing(a: Float32Array, x: number, y: number): boolean {
  let inside = false
  for (let i = 0, j = a.length - 2; i < a.length; j = i, i += 2) {
    const xi = a[i]!
    const yi = a[i + 1]!
    const xj = a[j]!
    const yj = a[j + 1]!
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

/** Index of the country at world point (x, y), or -1. */
export function countryAt(scene: Pick<Scene, 'rings' | 'bboxes'>, x: number, y: number): number {
  const { rings, bboxes } = scene
  for (let k = 0; k < rings.length; k++) {
    const b = k * 4
    if (x < bboxes[b]! || x > bboxes[b + 2]! || y < bboxes[b + 1]! || y > bboxes[b + 3]!) continue
    let inside = false
    for (const r of rings[k]!) if (inRing(r, x, y)) inside = !inside
    if (inside) return k
  }
  return -1
}

function graticule(toW: (p: [number, number]) => [number, number], step: number) {
  const lines: Float32Array[] = []
  for (let lon = -180; lon <= 180; lon += step) {
    const a: number[] = []
    for (let lat = LAT_MAX; lat >= LAT_MIN; lat -= 1) a.push(...toW(project(lon, lat)))
    lines.push(Float32Array.from(a))
  }
  for (let lat = Math.ceil(LAT_MIN / step) * step; lat <= LAT_MAX; lat += step) {
    const a: number[] = []
    for (let lon = -180; lon <= 180; lon += 2) a.push(...toW(project(lon, lat)))
    lines.push(Float32Array.from(a))
  }
  return lines
}

function buildLand(model: AtlasModel, base: Omit<Scene, 'land' | 'colonies' | 'cells' | 'intro'>) {
  const rand = rng(7)
  const { map, bboxes, anchors } = base
  const list: [number, number, number][] = []
  const g = 4.3
  const counts = new Int32Array(model.countries.length)
  for (let y = map.y; y < map.y + map.h; y += g)
    for (let x = map.x; x < map.x + map.w; x += g) {
      const jx = x + (rand() - 0.5) * g * 0.9
      const jy = y + (rand() - 0.5) * g * 0.9
      const k = countryAt(base, jx, jy)
      if (k < 0) continue
      counts[k]!++
      list.push([jx, jy, k])
    }
  model.countries.forEach((c, k) => {
    if (!c.samples) return
    const area = counts[k]! * g * g
    // sampled countries are denser: extra cells grow with √samples
    let extra = Math.round(Math.min(Math.max(area / 6, 10), 4.5 * Math.sqrt(c.samples)))
    const b = k * 4
    let tries = 0
    while (extra > 0 && tries++ < 20000) {
      const x = bboxes[b]! + rand() * (bboxes[b + 2]! - bboxes[b]!)
      const y = bboxes[b + 1]! + rand() * (bboxes[b + 3]! - bboxes[b + 1]!)
      if (countryAt(base, x, y) !== k) continue
      list.push([x, y, k])
      extra--
    }
    // tiny countries still get a few cells around their anchor
    for (let i = counts[k]!; i < 6; i++)
      list.push([anchors[k * 2]! + (rand() - 0.5) * 6, anchors[k * 2 + 1]! + (rand() - 0.5) * 6, k])
  })
  const n = list.length
  const land: LandCells = {
    n,
    x: new Float32Array(n),
    y: new Float32Array(n),
    angle: new Float32Array(n),
    size: new Float32Array(n),
    phase: new Float32Array(n),
    appear: new Float32Array(n),
    type: new Uint8Array(n),
    color: new Uint8Array(n),
    country: new Int32Array(n),
  }
  for (let i = 0; i < n; i++) {
    const [x, y, k] = list[i]!
    const c = model.countries[k]!
    land.x[i] = x
    land.y[i] = y
    land.country[i] = k
    land.type[i] = pickType(rand)
    land.size[i] = (land.type[i] === COCCUS ? 0.8 : 1) * (3.1 + rand() * 1.5)
    land.phase[i] = rand() * Math.PI * 2
    land.angle[i] = rand() * Math.PI * 2
    land.color[i] = c.samples
      ? C_VIRIDIS + Math.max(0, Math.min(N_LEVELS - 1, c.level + Math.round((rand() - 0.6) * 1.4)))
      : C_LAND + Math.floor(rand() * 3)
  }
  return land
}

function buildColonies(
  model: AtlasModel,
  base: Omit<Scene, 'land' | 'colonies' | 'cells' | 'intro'>,
) {
  const rand = rng(99)
  const { points } = model
  const n = points.count
  const cells: SampleCells = {
    x: new Float32Array(n),
    y: new Float32Array(n),
    angle: new Float32Array(n),
    phase: new Float32Array(n),
    type: new Uint8Array(n),
    color: new Uint8Array(n),
    colony: new Int32Array(n).fill(-1),
  }
  // points are sorted by country, then study
  const groups = new Map<string, { k: number; s: number; idx: number[] }>()
  for (let i = 0; i < n; i++) {
    const k = points.country[i]!
    const s = points.study[i]!
    if (k < 0 || s < 0) continue
    const key = `${k}|${s}`
    if (!groups.has(key)) groups.set(key, { k, s, idx: [] })
    groups.get(key)!.idx.push(i)
  }
  const byCountry = new Map<number, { k: number; s: number; idx: number[] }[]>()
  for (const g of groups.values()) {
    if (!byCountry.has(g.k)) byCountry.set(g.k, [])
    byCountry.get(g.k)!.push(g)
  }
  const colonies: Colony[] = []
  for (const [k, gs] of byCountry) {
    gs.sort((a, b) => b.idx.length - a.idx.length || a.s - b.s)
    const c = model.countries[k]!
    const b = k * 4
    const [x0, y0, x1, y1] = [
      base.bboxes[b]!,
      base.bboxes[b + 1]!,
      base.bboxes[b + 2]!,
      base.bboxes[b + 3]!,
    ]
    const cx = base.anchors[k * 2]!
    const cy = base.anchors[k * 2 + 1]!
    const placed: Colony[] = []
    for (const g of gs) {
      const r = PHY * Math.sqrt(g.idx.length) + SP * 0.6
      let best: { x: number; y: number } | null = null
      let bestScore = -Infinity
      // greedy, random-sampled placement: inside the country, not overlapping, near the anchor
      for (let t = 0; t < 260; t++) {
        const x = t === 0 ? cx : x0 + rand() * (x1 - x0)
        const y = t === 0 ? cy : y0 + rand() * (y1 - y0)
        if (t > 0 && countryAt(base, x, y) !== k) continue
        let minGap = Infinity
        for (const p of placed)
          minGap = Math.min(minGap, Math.hypot(x - p.x, y - p.y) - p.r - r - SP * 1.5)
        let out = 0
        for (let q = 0; q < 8; q++)
          if (countryAt(base, x + Math.cos(q * 0.785) * r, y + Math.sin(q * 0.785) * r) !== k) out++
        const score = Math.min(minGap, 0) * 4 - out * r * 0.6 - Math.hypot(x - cx, y - cy) * 0.15
        if (score > bestScore) {
          bestScore = score
          best = { x, y }
        }
      }
      best ??= { x: cx + (rand() - 0.5) * 4, y: cy + (rand() - 0.5) * 4 }
      const full = model.studies[g.s]!.countries.find(([iso3]) => iso3 === c.iso3)?.[1]
      const col: Colony = {
        k,
        s: g.s,
        samples: full ?? g.idx.length,
        x: best.x,
        y: best.y,
        r,
        points: g.idx,
      }
      placed.push(col)
      const ci = colonies.length
      colonies.push(col)
      g.idx.forEach((i, j) => {
        const rad = PHY * Math.sqrt(j + 0.5)
        const th = j * 2.399963
        cells.x[i] = best.x + Math.cos(th) * rad + (rand() - 0.5) * SP * 0.25
        cells.y[i] = best.y + Math.sin(th) * rad + (rand() - 0.5) * SP * 0.25
        cells.angle[i] = rand() * Math.PI * 2
        cells.phase[i] = rand() * Math.PI * 2
        cells.type[i] = pickType(rand)
        cells.color[i] = C_HEALTH + points.category[i]!
        cells.colony[i] = ci
      })
    }
  }
  return { colonies, cells }
}

function buildIntro(model: AtlasModel, land: LandCells, colonies: Colony[]): IntroSchedule {
  const rand = rng(21)
  const { studies } = model
  const order = studies
    .map((_, i) => i)
    .sort(
      (a, b) =>
        (studies[a]!.pub_year ?? 1e4) - (studies[b]!.pub_year ?? 1e4) ||
        studies[a]!.accession.localeCompare(studies[b]!.accession),
    )
  const years = studies.map((s) => s.pub_year).filter((y): y is number => y != null)
  const slot = (INTRO.s1 - INTRO.s0) / Math.max(1, order.length - 1)
  const start = new Float32Array(studies.length)
  order.forEach((s, j) => (start[s] = INTRO.s0 + j * slot))
  const studyColonies: number[][] = studies.map(() => [])
  colonies.forEach((c, ci) => studyColonies[c.s]!.push(ci))

  // Land cells of a sampled country appear as its cumulative sample count grows: cell j (in
  // random order) appears with the study that brings the count past (j + 0.5) / cells.
  const cellsOf: number[][] = model.countries.map(() => [])
  for (let i = 0; i < land.n; i++) cellsOf[land.country[i]!]!.push(i)
  model.countries.forEach((c, k) => {
    const list = cellsOf[k]!
    for (let j = list.length - 1; j > 0; j--) {
      const r = Math.floor(rand() * (j + 1))
      ;[list[j], list[r]] = [list[r]!, list[j]!]
    }
    if (!c.samples || c.studies.length === 0) {
      for (const i of list) land.appear[i] = INTRO.base0 + rand() * 0.45
      return
    }
    const steps = [...c.studies].sort((a, b) => start[a.study]! - start[b.study]!)
    const total = steps.reduce((acc, st) => acc + st.samples, 0)
    list.forEach((i, j) => {
      const thr = ((j + 0.5) / list.length) * total
      let cum = 0
      let st = steps[steps.length - 1]!.study
      for (const step of steps) {
        cum += step.samples
        if (cum >= thr) {
          st = step.study
          break
        }
      }
      land.appear[i] = start[st]! + rand() * slot * 0.9
    })
  })
  return {
    order,
    start,
    slot,
    colonies: studyColonies,
    yearMin: years.length ? Math.min(...years) : null,
    yearMax: years.length ? Math.max(...years) : null,
    noYear: studies.length - years.length,
  }
}

/** Lays the model out for a canvas of `width` × `height` CSS px. */
export function buildScene(model: AtlasModel, width: number, height: number): Scene {
  const plot = plotRect(width, height)
  const [x0] = project(-180, 0)
  const [x1] = project(180, 0)
  const yTop = project(0, LAT_MAX)[1]
  const yBot = project(0, LAT_MIN)[1]
  const scale = Math.min((plot.w - 8) / (x1 - x0), (plot.h - 8) / (yTop - yBot))
  const mw = (x1 - x0) * scale
  const mh = (yTop - yBot) * scale
  const ox = plot.x + plot.w / 2
  const oy = plot.y + plot.h / 2 - mh / 2 + yTop * scale
  const map = { x: ox - mw / 2, y: oy - yTop * scale, w: mw, h: mh }
  const toW = ([x, y]: [number, number]): [number, number] => [ox + x * scale, oy - y * scale]

  const nc = model.countries.length
  const bboxes = new Float32Array(nc * 4)
  const anchors = new Float32Array(nc * 2)
  const rings = model.countries.map((c, k) => {
    let bx0 = Infinity
    let by0 = Infinity
    let bx1 = -Infinity
    let by1 = -Infinity
    const out: Float32Array[] = []
    for (const poly of c.rings)
      for (const ring of poly) {
        const a = new Float32Array(ring.length * 2)
        ring.forEach((pt, i) => {
          const [sx, sy] = toW(pt)
          a[i * 2] = sx
          a[i * 2 + 1] = sy
          bx0 = Math.min(bx0, sx)
          bx1 = Math.max(bx1, sx)
          by0 = Math.min(by0, sy)
          by1 = Math.max(by1, sy)
        })
        out.push(a)
      }
    bboxes.set([bx0, by0, bx1, by1], k * 4)
    anchors.set(toW(project(c.anchor[0], c.anchor[1])), k * 2)
    return out
  })

  const outline: number[] = []
  for (let lat = LAT_MIN; lat <= LAT_MAX; lat++) outline.push(...toW(project(-180, lat)))
  for (let lat = LAT_MAX; lat >= LAT_MIN; lat--) outline.push(...toW(project(180, lat)))
  outline.push(outline[0]!, outline[1]!)

  const base = {
    width,
    height,
    plot,
    scale,
    map,
    ox,
    oy,
    rings,
    bboxes,
    anchors,
    graticule30: graticule(toW, 30),
    graticule10: graticule(toW, 10),
    outline: Float32Array.from(outline),
  }
  const land = buildLand(model, base)
  const { colonies, cells } = buildColonies(model, base)
  const intro = buildIntro(model, land, colonies)
  return { ...base, land, colonies, cells, intro }
}

export const clamp01 = (t: number) => Math.max(0, Math.min(1, t))
export const smooth = (t: number) => t * t * (3 - 2 * t)
export const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

export interface IntroTotals {
  samples: number
  countries: number
  studies: number
  /** Bases sequenced, `null` when unknown. */
  bases: number | null
}

/**
 * Cumulative totals at intro time `t`: each study's samples and bases count in as its cells
 * fade in; a study (and its countries) counts once it has started.
 */
export function introTotals(model: AtlasModel, intro: IntroSchedule, t: number): IntroTotals {
  let samples = 0
  let bases = 0
  let studies = 0
  const countries = new Set<string>()
  model.studies.forEach((s, i) => {
    const start = intro.start[i]!
    if (t < start) return
    const f = clamp01((t - start) / INTRO.fade)
    studies++
    for (const [iso3] of s.countries) countries.add(iso3)
    samples += s.samples * f
    bases += s.bases * f
  })
  return {
    samples,
    countries: countries.size,
    studies,
    bases: model.totals.bases == null ? null : bases,
  }
}
