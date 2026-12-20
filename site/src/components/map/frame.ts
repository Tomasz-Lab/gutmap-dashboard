import { LAT_MAX, LAT_MIN, formatLat, formatLon, project } from '../../lib/geo/projection'

// The map's figure frame (ADR 0014): Natural Earth I, latitude cropped to LAT_MIN…LAT_MAX, a
// 30° graticule and lat/lon labels. No ECharts import here, so the dashboard chunk can size the
// frame and its skeleton before the map chunk arrives. The frame's lines are in frameGeo.ts.

/** The map's zoom and centre (ECharts' own units); the default shows the whole crop. */
export interface MapView {
  zoom: number
  center?: number[]
}

export const DEFAULT_MAP_VIEW: MapView = { zoom: 1 }

/** Whether the user has zoomed or panned away from the default view. */
export const isMoved = (view: MapView) => view.zoom !== 1 || view.center !== undefined

/** Graticule step in degrees. */
export const GRATICULE_STEP = 30

const [X_MIN] = project(-180, 0)
const [X_MAX] = project(180, 0)
const Y_MIN = project(0, LAT_MIN)[1]
const Y_MAX = project(0, LAT_MAX)[1]

/** Width / height of the cropped projected world; the map frame keeps this aspect ratio. */
export const MAP_ASPECT = (X_MAX - X_MIN) / (Y_MAX - Y_MIN)

/** `from`, `from + step`, … and always `to` itself. */
export const range = (from: number, to: number, step: number) => {
  const out: number[] = []
  for (let v = from; v < to; v += step) out.push(v)
  out.push(to)
  return out
}

/** Inner meridians (−150…150) and parallels (−30…60); ±180 and the crop edges are the outline. */
export const MERIDIANS = range(-180 + GRATICULE_STEP, 180 - GRATICULE_STEP, GRATICULE_STEP)
export const PARALLELS = range(-GRATICULE_STEP, 60, GRATICULE_STEP)

export interface FrameTick {
  label: string
  /** Position along the frame edge, 0–100 (% of width for longitudes, of height for latitudes). */
  at: number
}

/** Longitude labels above the frame, where each meridian crosses the equator. */
export const LON_TICKS: FrameTick[] = MERIDIANS.map((lon) => ({
  label: formatLon(lon),
  at: ((project(lon, 0)[0] - X_MIN) / (X_MAX - X_MIN)) * 100,
}))

/** Latitude labels left of the frame (y depends only on latitude). */
export const LAT_TICKS: FrameTick[] = PARALLELS.map((lat) => ({
  label: formatLat(lat),
  at: ((Y_MAX - project(0, lat)[1]) / (Y_MAX - Y_MIN)) * 100,
}))
