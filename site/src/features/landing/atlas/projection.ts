// Natural Earth I projection (Šavrič et al. 2011), in unit coordinates (equator half-width
// 0.8707 × π). The atlas draws the world between LAT_MIN and LAT_MAX (no Antarctica).

export const LAT_MIN = -57
export const LAT_MAX = 84
/** Kilometres per projected unit along the equator (for the scale bar). */
export const KM_PER_UNIT = 6371 / 0.8707

const RAD = Math.PI / 180

/** Projects longitude/latitude (degrees) to Natural Earth I unit coordinates (y up). */
export function project(lon: number, lat: number): [number, number] {
  const l = lon * RAD
  const p = lat * RAD
  const p2 = p * p
  const p4 = p2 * p2
  return [
    l * (0.8707 - 0.131979 * p2 + p4 * (-0.013791 + p4 * (0.003971 * p2 - 0.001529 * p4))),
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

export const formatLon = (lon: number) =>
  lon === 0 ? '0°' : `${Math.abs(lon)}°${lon < 0 ? 'W' : 'E'}`
export const formatLat = (lat: number) =>
  lat === 0 ? '0°' : `${Math.abs(lat)}°${lat < 0 ? 'S' : 'N'}`
