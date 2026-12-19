/**
 * Which countries get their exact count printed on the map.
 *
 * A label is drawn when the country has samples and either its shape is large enough on screen
 * (`area × zoom² ≥ LABEL_MIN_AREA`, area in square degrees) or it holds at least
 * `LABEL_MIN_SHARE` of the samples on the map. On top of this, ECharts hides labels that would
 * overlap (`labelLayout.hideOverlap`), so tiny or crowded countries (e.g. in Europe) gain their
 * labels as the user zooms in. Every count is always available in the tooltip.
 */
export const LABEL_MIN_AREA = 12
export const LABEL_MIN_SHARE = 0.05

type Ring = number[][]
type Geometry =
  { type: 'Polygon'; coordinates: Ring[] } | { type: 'MultiPolygon'; coordinates: Ring[][] }

/** Planar area of a ring in square degrees (shoelace). */
function ringArea(ring: Ring): number {
  let sum = 0
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[j]!
    const b = ring[i]!
    sum += (a[0]! * b[1]! - b[0]! * a[1]!) / 2
  }
  return Math.abs(sum)
}

/** Area of a country's outer rings in square degrees (holes ignored; good enough for labels). */
export function geometryArea(geometry: Geometry): number {
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates
  return polygons.reduce((total, rings) => total + (rings[0] ? ringArea(rings[0]) : 0), 0)
}

/** Whether to print the count on a country (see module docs for the rule). */
export function shouldLabel(count: number, area: number, mapTotal: number, zoom = 1): boolean {
  if (count <= 0) return false
  if (area * zoom * zoom >= LABEL_MIN_AREA) return true
  return mapTotal > 0 && count / mapTotal >= LABEL_MIN_SHARE
}
