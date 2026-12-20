import { LAT_MAX, LAT_MIN } from '../../lib/geo/projection'
import { MERIDIANS, PARALLELS, range } from './frame'

// The outline of the cropped globe and the graticule as GeoJSON lines, registered with the
// country shapes (only the lazy map chunk needs them).

/** Region names of the frame features; they start with `_`, which no ISO3 code does. */
export const OUTLINE_NAME = '_outline'
export const GRATICULE_NAME = '_graticule'
export const isFrameRegion = (name: string) => name.startsWith('_')

/** Densify meridians and the outline every 2° (they are curves in Natural Earth I). */
const SEGMENT = 2

const meridian = (lon: number) => range(LAT_MIN, LAT_MAX, SEGMENT).map((lat) => [lon, lat])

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
