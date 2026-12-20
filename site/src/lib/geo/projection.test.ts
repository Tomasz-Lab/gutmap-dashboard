import { describe, expect, it } from 'vitest'
import { LAT_MAX, LAT_MIN, latitudeOf, project, unproject } from './projection'

describe('Natural Earth I projection', () => {
  it('maps the origin to the origin and keeps the equator half-width at 0.8707 × π', () => {
    expect(project(0, 0)).toEqual([0, 0])
    expect(project(180, 0)[0]).toBeCloseTo(0.8707 * Math.PI, 10)
    expect(project(-180, 0)[0]).toBeCloseTo(-0.8707 * Math.PI, 10)
  })

  it('is symmetric about the equator and the central meridian', () => {
    const [x, y] = project(42, 37)
    expect(project(-42, 37)).toEqual([-x, y])
    expect(project(42, -37)).toEqual([x, -y])
  })

  it('unprojects every point of a 15° grid back to its longitude and latitude', () => {
    for (let lon = -180; lon <= 180; lon += 15) {
      for (let lat = -90; lat <= 90; lat += 15) {
        const [x, y] = project(lon, lat)
        const [lon2, lat2] = unproject(x, y)
        expect(lat2).toBeCloseTo(lat, 5)
        expect(lon2).toBeCloseTo(lon, 5)
      }
    }
  })

  it('round-trips the crop corners and the poles', () => {
    for (const [lon, lat] of [
      [-180, LAT_MIN],
      [180, LAT_MAX],
      [180, 90],
      [-180, -90],
      [0, 90],
    ] as const) {
      const [lon2, lat2] = unproject(...project(lon, lat))
      expect(lon2).toBeCloseTo(lon, 5)
      expect(lat2).toBeCloseTo(lat, 5)
    }
  })

  it('clamps a y beyond the poles to ±90', () => {
    const top = project(0, 90)[1]
    expect(unproject(0, top + 1)[1]).toBeCloseTo(90, 5)
    expect(unproject(0, -top - 1)[1]).toBeCloseTo(-90, 5)
    expect(latitudeOf(10)).toBeCloseTo(90, 5)
  })

  it('does not wrap an x outside the outline', () => {
    const [x, y] = project(180, 30)
    const [lon] = unproject(x * 1.5, y)
    expect(lon).toBeCloseTo(270, 5)
  })
})
