import { describe, expect, it } from 'vitest'
import worldJson from '../../../../public/geo/countries-110m.json?raw'
import { GEO, LANDING, SUMMARY } from '../testData'
import { buildAtlasModel, type CountryGeometry } from './model'
import { categoryOfGroup, HEALTH_CATEGORIES, UNKNOWN_CATEGORY } from './palette'
import { latitudeOf, project } from '../../../lib/geo/projection'
import { buildScene, countryAt, introTotals, INTRO, isCountryAt, plotRect, rng } from './scene'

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

describe('countryAt and isCountryAt with the hit index (#106)', () => {
  // The real world map: big rings (Russia, Canada) use the banded edge lists.
  const model = buildAtlasModel(JSON.parse(worldJson) as CountryGeometry, LANDING, SUMMARY)

  it('answers exactly like a scan over every country and ring', () => {
    for (const [w, h] of [
      [1016, 900],
      [412, 600],
    ]) {
      const scene = buildScene(model, w!, h!)
      // without `hit`, countryAt scans every country and ring (the reference)
      const scan = { rings: scene.rings, bboxes: scene.bboxes }
      expect(scene.hit.ringBands.flat().some((b) => b != null)).toBe(true)
      const rand = rng(5)
      const { map } = scene
      let found = 0
      for (let i = 0; i < 8000; i++) {
        // the map area plus a margin, so points outside the index grid are covered too
        const x = map.x - 20 + rand() * (map.w + 40)
        const y = map.y - 20 + rand() * (map.h + 40)
        const k = countryAt(scene, x, y)
        expect(k).toBe(countryAt(scan, x, y))
        if (k >= 0) found++
        // isCountryAt(k) is countryAt === k, for the country found and a random other one
        const other = Math.floor(rand() * scene.rings.length)
        for (const j of [k, other])
          if (j >= 0) expect(isCountryAt(scene, j, x, y)).toBe(countryAt(scan, x, y) === j)
      }
      // ring vertices and bounding-box corners, where rounding would show first
      for (let k = 0; k < scene.rings.length; k += 7)
        for (const ring of scene.rings[k]!)
          for (let j = 0; j < ring.length; j += 2) {
            const [x, y] = [ring[j]!, ring[j + 1]!]
            expect(countryAt(scene, x, y)).toBe(countryAt(scan, x, y))
          }
      expect(found).toBeGreaterThan(400)
    }
  }, 20_000)
})
