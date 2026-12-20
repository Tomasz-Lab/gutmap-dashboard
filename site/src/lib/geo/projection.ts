// Natural Earth I projection (Šavrič et al. 2011), in unit coordinates (equator half-width
// 0.8707 × π). The landing atlas and the dashboard map draw the world between LAT_MIN and
// LAT_MAX (no Antarctica).

export const LAT_MIN = -57
export const LAT_MAX = 84
/** Kilometres per projected unit along the equator (for the scale bar). */
export const KM_PER_UNIT = 6371 / 0.8707

const RAD = Math.PI / 180

/** x of a point divided by its longitude in radians; depends only on the latitude. */
function xScale(latRad: number): number {
  const p2 = latRad * latRad
  const p4 = p2 * p2
  return 0.8707 - 0.131979 * p2 + p4 * (-0.013791 + p4 * (0.003971 * p2 - 0.001529 * p4))
}

/** Projects longitude/latitude (degrees) to Natural Earth I unit coordinates (y up). */
export function project(lon: number, lat: number): [number, number] {
  const p = lat * RAD
  const p2 = p * p
  const p4 = p2 * p2
  return [
    lon * RAD * xScale(p),
    p * (1.007226 + p2 * (0.015085 + p4 * (-0.044475 + 0.028874 * p2 - 0.005916 * p4))),
  ]
}

/** Latitude (degrees) of a projected y; y depends only on latitude, so bisection is exact. */
export function latitudeOf(projectedY: number): number {
  let lo = -90
  let hi = 90
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2
    if (project(0, mid)[1] < projectedY) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}

/**
 * Inverse of `project`: unit coordinates (y up) to longitude/latitude in degrees. A y beyond
 * the poles gives ±90. An x outside the map's outline gives a longitude beyond ±180 (it is
 * not wrapped), so callers can tell that the point is off the globe.
 */
export function unproject(x: number, y: number): [number, number] {
  const lat = latitudeOf(y)
  return [x / xScale(lat * RAD) / RAD, lat]
}

export const formatLon = (lon: number) =>
  lon === 0 ? '0°' : `${Math.abs(lon)}°${lon < 0 ? 'W' : 'E'}`
export const formatLat = (lat: number) =>
  lat === 0 ? '0°' : `${Math.abs(lat)}°${lat < 0 ? 'S' : 'N'}`
