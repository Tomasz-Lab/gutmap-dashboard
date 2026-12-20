import { describe, expect, it } from 'vitest'
import { GEO, LANDING, SUMMARY } from '../testData'
import { buildAtlasModel } from './model'
import { categoryOfGroup, HEALTH_CATEGORIES, UNKNOWN_CATEGORY } from './palette'
import { latitudeOf, project } from './projection'
import { buildScene, countryAt, introTotals, INTRO, plotRect } from './scene'

describe('projection', () => {
  it('inverts latitude', () => {
    for (const lat of [-50, 0, 33.3, 80]) expect(latitudeOf(project(0, lat)[1])).toBeCloseTo(lat, 4)
  })
})

describe('palette', () => {
  it('maps health groups to at most seven categories, unknown last', () => {
    expect(HEALTH_CATEGORIES.length).toBeLessThanOrEqual(7)
    expect(categoryOfGroup('healthy')).toBe(0)
    expect(categoryOfGroup('neurological')).toBe(categoryOfGroup('other_disease'))
    expect(categoryOfGroup('unknown')).toBe(UNKNOWN_CATEGORY)
    expect(categoryOfGroup('something new')).toBe(UNKNOWN_CATEGORY)
  })
})

describe('buildAtlasModel', () => {
  const model = buildAtlasModel(GEO, LANDING, SUMMARY)

  it('joins geometry, summary and studies (full counts)', () => {
    expect(model.countries.map((c) => c.iso3)).toEqual(['DEU', 'USA', 'BRA'])
    const deu = model.countries[0]!
    expect(deu.samples).toBe(3)
    expect(deu.name).toBe('Germany')
    expect(deu.studies).toEqual([
      { study: 0, samples: 2 },
      { study: 1, samples: 1 },
    ])
    expect(deu.health[0]).toBe(2)
    expect(deu.health[categoryOfGroup('cancer')]).toBe(1)
    expect(model.countries[2]!.samples).toBe(0)
    expect(model.countries[2]!.level).toBe(-1)
    expect(model.totals).toEqual({ samples: 6, studies: 2, countries: 2, bases: 3e12 })
    expect(model.unknownCountrySamples).toBe(1)
    expect(model.capped).toBe(false)
    expect(model.studies[0]!.title).toBe('First')
    expect(model.studies[1]!.title).toBe('PRJ2')
  })

  it('decodes the points', () => {
    const p = model.points
    expect(Array.from(p.country)).toEqual([0, 0, 0, 1, 1, -1])
    expect(p.category[2]).toBe(categoryOfGroup('cancer'))
    expect(p.sex.slice(0, 3)).toEqual(['female', 'male', 'unknown'])
    expect(p.label[0]).toBe('healthy')
  })

  it('counts samples from countries without a shape', () => {
    const summary = {
      ...SUMMARY,
      per_country: [
        ...SUMMARY.per_country,
        { iso3: 'SGP', name: 'Singapore', continent: 'Asia', samples: 4, studies: 1 },
      ],
    }
    const m = buildAtlasModel(GEO, LANDING, summary)
    expect(m.undrawnCountrySamples).toBe(4)
    expect(model.undrawnCountrySamples).toBe(0)
    expect(m.basesUnknownSamples).toBe(0)
  })

  it('works without summary.json', () => {
    const m = buildAtlasModel(GEO, LANDING, null)
    expect(m.totals.countries).toBe(2)
    expect(m.countries[0]!.samples).toBe(3)
    expect(m.unknownCountrySamples).toBe(1)
  })
})

describe('buildScene', () => {
  const model = buildAtlasModel(GEO, LANDING, SUMMARY)
  const scene = buildScene(model, 1016, 900)

  it('lays out the plot like the approved prototype at 1440 × 900', () => {
    expect(plotRect(1016, 900)).toEqual({ x: 56, y: scene.plot.y, w: 860, h: scene.plot.h })
    expect(scene.plot.h).toBeGreaterThan(380)
  })

  it('finds countries and puts one colony per (country, study)', () => {
    const k = countryAt(scene, scene.anchors[0]!, scene.anchors[1]!)
    expect(k).toBe(0)
    expect(countryAt(scene, 0, 0)).toBe(-1)
    expect(scene.colonies.map((c) => [c.k, c.s, c.samples])).toEqual([
      [0, 0, 2],
      [0, 1, 1],
      [1, 0, 1],
      [1, 1, 1],
    ])
    // the point with an unknown country is not drawn
    expect(scene.cells.colony[5]).toBe(-1)
    expect(scene.land.n).toBeGreaterThan(0)
  })

  it('is deterministic', () => {
    const again = buildScene(model, 1016, 900)
    expect(Array.from(again.land.x)).toEqual(Array.from(scene.land.x))
    expect(again.colonies.map((c) => [c.x, c.y])).toEqual(scene.colonies.map((c) => [c.x, c.y]))
  })

  it('adds studies in order of publication year and counts up to the totals', () => {
    expect(scene.intro.order).toEqual([0, 1])
    expect(scene.intro.yearMin).toBe(2015)
    expect(scene.intro.noYear).toBe(1)
    expect(introTotals(model, scene.intro, 0)).toEqual({
      samples: 0,
      countries: 0,
      studies: 0,
      bases: 0,
    })
    expect(introTotals(model, scene.intro, INTRO.end)).toEqual({
      samples: 6 - 0,
      countries: 2,
      studies: 2,
      bases: 3e12,
    })
  })
})
