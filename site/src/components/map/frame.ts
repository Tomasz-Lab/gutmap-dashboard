import { LAT_MAX, LAT_MIN, formatLat, formatLon, project } from '../../lib/geo/projection'

// The map's figure frame (ADR 0014): Natural Earth I, latitude cropped to LAT_MIN…LAT_MAX, a
// 30° graticule and the outline of the globe. No ECharts import here, so the dashboard chunk
// can size the frame and its skeleton before the map chunk arrives.

/** Region names of the frame features; they start with `_`, which no ISO3 code does. */
export const OUTLINE_NAME = '_outline'
export const GRATICULE_NAME = '_graticule'
export const isFrameRegion = (name: string) => name.startsWith('_')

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
/** Densify meridians and the outline every 2° (they are curves in Natural Earth I). */
const SEGMENT = 2

const [X_MIN] = project(-180, 0)
const [X_MAX] = project(180, 0)
const Y_MIN = project(0, LAT_MIN)[1]
const Y_MAX = project(0, LAT_MAX)[1]

/** Width / height of the cropped projected world; the map frame keeps this aspect ratio. */
export const MAP_ASPECT = (X_MAX - X_MIN) / (Y_MAX - Y_MIN)

const range = (from: number, to: number, step: number) => {
  const out: number[] = []
  for (let v = from; v < to; v += step) out.push(v)
  out.push(to)
  return out
}

const meridian = (lon: number) => range(LAT_MIN, LAT_MAX, SEGMENT).map((lat) => [lon, lat])

/** Inner meridians (−150…150) and parallels (−30…60); ±180 and the crop edges are the outline. */
const MERIDIANS = range(-180 + GRATICULE_STEP, 180 - GRATICULE_STEP, GRATICULE_STEP)
const PARALLELS = range(-GRATICULE_STEP, 60, GRATICULE_STEP)

interface LineFeature {
  type: 'Feature'
  properties: { iso3: string; name: string }
  geometry: { type: 'MultiLineString'; coordinates: number[][][] }
}

/**
 * Line features drawn under the countries: the outline of the cropped globe and the graticule.
 * Parallels are straight in Natural Earth I, so two points each are enough. The outline also
 * fixes the map's bounding box to exactly the crop.
 */
export function frameFeatures(): LineFeature[] {
  const line = (name: string, coordinates: number[][][]): LineFeature => ({
    type: 'Feature',
    properties: { iso3: name, name },
    geometry: { type: 'MultiLineString', coordinates },
  })
  return [
    line(OUTLINE_NAME, [
      meridian(-180),
      meridian(180),
      [
        [-180, LAT_MAX],
        [180, LAT_MAX],
      ],
      [
        [-180, LAT_MIN],
        [180, LAT_MIN],
      ],
    ]),
    line(GRATICULE_NAME, [
      ...MERIDIANS.map(meridian),
      ...PARALLELS.map((lat) => [
        [-180, lat],
        [180, lat],
      ]),
    ]),
  ]
}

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
