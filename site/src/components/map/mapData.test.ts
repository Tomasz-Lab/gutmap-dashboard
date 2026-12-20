import { describe, expect, it } from 'vitest'
import { LABEL_MIN_AREA } from './labels'
import { buildMapData, formatShare, toCountMap, unmappedCounts } from './mapData'

const areas = new Map([
  ['USA', 1000],
  ['NLD', 1],
  ['BRA', 800],
  ['EGY', 90],
  ['FJI', 2],
])
const outline = { color: '#3451d1', width: 2.5 }

describe('buildMapData', () => {
  it('turns counts into scale values, keeps raw counts and drops codes without a shape', () => {
    const data = buildMapData({
      counts: toCountMap({ USA: 1000, NLD: 10, SGP: 50, unknown: 99, EGY: 0 }),
      selected: [],
      scale: 'log',
      areas,
      outline,
    })
    expect(data.map((d) => d.name)).toEqual(['USA', 'NLD'])
    expect(data[0]).toMatchObject({ name: 'USA', count: 1000, selected: false })
    expect(data[0]!.value).toBeCloseTo(3)
    expect(data[0]!.itemStyle).toBeUndefined()
  })

  it('adds unselected countries as addable: off the scale, unlabelled, after the selection', () => {
    const data = buildMapData({
      counts: toCountMap({ NLD: 10 }),
      selected: ['NLD', 'FJI'],
      scale: 'log',
      areas,
      outline,
      addable: toCountMap({ USA: 1000, SGP: 50, NLD: 3, EGY: 0 }),
    })
    expect(data.map((d) => d.name)).toEqual(['USA', 'NLD', 'FJI'])
    const usa = data[0]!
    expect(usa).toMatchObject({
      count: 1000,
      selected: false,
      addable: true,
      label: { show: false },
    })
    expect(usa.value).toBeNaN()
    expect(usa.itemStyle).toBeUndefined()
    // Labels are sized against the selection only: NLD holds all of it.
    expect(data[1]).toMatchObject({ name: 'NLD', selected: true, label: { show: true } })
    expect(data[1]!.addable).toBeUndefined()
  })

  it('uses raw counts on the linear scale', () => {
    const data = buildMapData({
      counts: new Map([['BRA', 7]]),
      selected: [],
      scale: 'linear',
      areas,
      outline,
    })
    expect(data[0]!.value).toBe(7)
  })

  it('outlines selected countries, including ones with no samples (kept off the scale)', () => {
    const data = buildMapData({
      counts: toCountMap({ USA: 5, BRA: 3 }),
      selected: ['BRA', 'EGY'],
      scale: 'log',
      areas,
      outline,
    })
    const egy = data.find((d) => d.name === 'EGY')!
    expect(egy.count).toBe(0)
    expect(egy.value).toBeNaN()
    expect(egy.label.show).toBe(false)
    expect(egy.itemStyle).toEqual({ borderColor: '#3451d1', borderWidth: 2.5 })
    expect(data.find((d) => d.name === 'BRA')!.selected).toBe(true)
  })

  it('applies the label rule and puts the largest counts first', () => {
    const data = buildMapData({
      counts: toCountMap({ FJI: 1, NLD: 500, USA: 20 }),
      selected: [],
      scale: 'log',
      areas,
      outline,
    })
    expect(data.map((d) => [d.name, d.label.show])).toEqual([
      ['NLD', true], // small, but most of the samples
      ['USA', true], // large
      ['FJI', false], // small and few samples
    ])
    const zoomed = buildMapData({
      counts: toCountMap({ FJI: 1, NLD: 500 }),
      selected: [],
      scale: 'log',
      areas,
      outline,
      zoom: Math.ceil(Math.sqrt(LABEL_MIN_AREA / 2)), // FJI area 2 → 2 × zoom² ≥ LABEL_MIN_AREA
    })
    expect(zoomed.find((d) => d.name === 'FJI')!.label.show).toBe(true)
  })
})

describe('formatShare', () => {
  it('formats the share of the selection', () => {
    expect(formatShare(25, 100)).toBe('25%')
    expect(formatShare(1, 300)).toBe('0.3%')
    expect(formatShare(1, 10_000)).toBe('<0.1%')
    expect(formatShare(0, 100)).toBe('0%')
    expect(formatShare(5, 0)).toBe('\u2013')
  })
})

describe('unmappedCounts', () => {
  it('lists countries with samples but no shape, largest first, without unknown', () => {
    const counts = new Map([
      ['NLD', 40],
      ['SGP', 3],
      ['MLT', 12],
      ['HKG', 0],
      ['unknown', 7],
    ])
    const areas = new Map([['NLD', 5]])
    expect(unmappedCounts(counts, areas)).toEqual([
      { iso3: 'MLT', count: 12 },
      { iso3: 'SGP', count: 3 },
    ])
  })
})
