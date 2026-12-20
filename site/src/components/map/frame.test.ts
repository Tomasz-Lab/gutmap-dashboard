import { describe, expect, it } from 'vitest'
import { LAT_MAX, LAT_MIN } from '../../lib/geo/projection'
import { isMoved, LAT_TICKS, LON_TICKS, MAP_ASPECT } from './frame'
import { frameFeatures, GRATICULE_NAME, isFrameRegion, OUTLINE_NAME } from './frameGeo'

describe('map frame', () => {
  it('has the aspect ratio of the cropped Natural Earth I world', () => {
    expect(MAP_ASPECT).toBeGreaterThan(2.2)
    expect(MAP_ASPECT).toBeLessThan(2.4)
  })

  it('outlines the crop and draws a 30° graticule inside it', () => {
    const [outline, graticule] = frameFeatures()
    expect(outline!.properties.iso3).toBe(OUTLINE_NAME)
    expect(graticule!.properties.iso3).toBe(GRATICULE_NAME)
    const points = [outline!, graticule!].flatMap((f) => f.geometry.coordinates.flat())
    for (const [lon, lat] of points) {
      expect(Math.abs(lon!)).toBeLessThanOrEqual(180)
      expect(lat).toBeGreaterThanOrEqual(LAT_MIN)
      expect(lat).toBeLessThanOrEqual(LAT_MAX)
    }
    // 11 inner meridians (150°W…150°E) and 4 parallels (30°S…60°N).
    expect(graticule!.geometry.coordinates).toHaveLength(15)
    expect(isFrameRegion(OUTLINE_NAME)).toBe(true)
    expect(isFrameRegion('USA')).toBe(false)
  })

  it('places the labels inside the frame, evenly for longitudes', () => {
    expect(LON_TICKS.map((t) => t.label)).toEqual([
      '150°W',
      '120°W',
      '90°W',
      '60°W',
      '30°W',
      '0°',
      '30°E',
      '60°E',
      '90°E',
      '120°E',
      '150°E',
    ])
    expect(LON_TICKS[5]!.at).toBeCloseTo(50)
    expect(LON_TICKS[1]!.at - LON_TICKS[0]!.at).toBeCloseTo(100 / 12)
    expect(LAT_TICKS.map((t) => t.label)).toEqual(['30°S', '0°', '30°N', '60°N'])
    const tops = LAT_TICKS.map((t) => t.at)
    expect(tops).toEqual([...tops].sort((a, b) => b - a)) // north is up
    expect(tops.every((t) => t > 0 && t < 100)).toBe(true)
  })

  it('knows when the view has moved', () => {
    expect(isMoved({ zoom: 1 })).toBe(false)
    expect(isMoved({ zoom: 2 })).toBe(true)
    expect(isMoved({ zoom: 1, center: [0, 0] })).toBe(true)
  })
})
