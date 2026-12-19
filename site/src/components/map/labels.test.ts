import { describe, expect, it } from 'vitest'
import { geometryArea, LABEL_MIN_AREA, LABEL_MIN_SHARE, shouldLabel } from './labels'

const square = (size: number) => [
  [0, 0],
  [size, 0],
  [size, size],
  [0, size],
  [0, 0],
]

describe('geometryArea', () => {
  it('sums the outer rings of polygons and ignores holes', () => {
    expect(geometryArea({ type: 'Polygon', coordinates: [square(4), square(1)] })).toBe(16)
    expect(geometryArea({ type: 'MultiPolygon', coordinates: [[square(2)], [square(3)]] })).toBe(13)
  })
})

describe('shouldLabel', () => {
  it('never labels countries without samples', () => {
    expect(shouldLabel(0, 1000, 100)).toBe(false)
  })

  it('labels large countries', () => {
    expect(shouldLabel(3, LABEL_MIN_AREA, 10_000)).toBe(true)
    expect(shouldLabel(3, LABEL_MIN_AREA - 1, 10_000)).toBe(false)
  })

  it('labels small countries holding a large share of the map', () => {
    expect(shouldLabel(LABEL_MIN_SHARE * 1000, 1, 1000)).toBe(true)
    expect(shouldLabel(LABEL_MIN_SHARE * 1000 - 1, 1, 1000)).toBe(false)
  })

  it('labels small countries once the map is zoomed in far enough', () => {
    const area = LABEL_MIN_AREA / 4
    expect(shouldLabel(3, area, 10_000, 1)).toBe(false)
    expect(shouldLabel(3, area, 10_000, 2)).toBe(true)
  })
})
