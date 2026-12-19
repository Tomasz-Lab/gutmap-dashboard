import { describe, expect, it } from 'vitest'
import countriesCsv from '../../../../pipeline/src/pipeline/vocab/countries.csv?raw'
import geoJson from '../../../public/geo/countries-110m.json?raw'
import type { CountryGeometry } from './geometry'

/**
 * Countries and territories in the pipeline vocabulary that are too small for Natural Earth
 * 1:110m and therefore have no shape on the map. French Guiana (GUF) is drawn as part of
 * France's shape at this scale, so GUF samples are not shown on the map either.
 */
const ABSENT_FROM_110M = new Set(
  `
  ABW AIA ALA AND ASM ATG BES BHR BLM BMU BRB BVT CCK
  COK COM CPV CUW CXR CYM DMA FRO FSM GGY GIB GLP GRD
  GUF GUM HKG HMD IMN IOT JEY KIR KNA LCA LIE MAC MAF
  MCO MDV MHL MLT MNP MSR MTQ MUS MYT NFK NIU NRU PCN
  PLW PYF REU SGP SGS SHN SJM SMR SPM STP SXM SYC TCA
  TKL TON TUV UMI VAT VCT VGB VIR WLF WSM
  `
    .trim()
    .split(/\s+/),
)

/** Natural Earth units without an ISO 3166 code of their own (N. Cyprus, Somaliland). */
const NON_ISO_SHAPES = new Set(['CYN', 'SOL'])

const geo = JSON.parse(geoJson) as CountryGeometry
const shapes = new Set(geo.features.map((f) => f.properties.iso3))
const vocab = countriesCsv
  .trim()
  .split('\n')
  .slice(1)
  .map((line) => line.split(',')[0]!)

describe('countries-110m.json', () => {
  it('has a shape for every vocabulary country that exists in Natural Earth 110m', () => {
    const missing = vocab.filter((iso3) => !shapes.has(iso3) && !ABSENT_FROM_110M.has(iso3))
    expect(missing).toEqual([])
  })

  it('keeps the allowlist honest: no allowlisted code has a shape', () => {
    expect([...ABSENT_FROM_110M].filter((iso3) => shapes.has(iso3))).toEqual([])
    expect([...ABSENT_FROM_110M].filter((iso3) => !vocab.includes(iso3))).toEqual([])
  })

  it('only uses vocabulary codes, apart from the known non-ISO shapes', () => {
    const vocabSet = new Set(vocab)
    expect([...shapes].filter((iso3) => !vocabSet.has(iso3))).toEqual([...NON_ISO_SHAPES])
  })

  it('joins on ISO3 where Natural Earth has ISO_A3 = -99 or its own code', () => {
    for (const iso3 of ['FRA', 'NOR', 'XKX', 'ESH', 'PSE', 'SSD']) expect(shapes).toContain(iso3)
    for (const code of ['KOS', 'SAH', 'PSX', 'SDS', '-99']) expect(shapes).not.toContain(code)
  })

  it('has unique codes and only { iso3, name, cp } properties', () => {
    expect(shapes.size).toBe(geo.features.length)
    for (const f of geo.features) {
      expect(Object.keys(f.properties).sort()).toEqual(['cp', 'iso3', 'name'])
      expect(f.properties.iso3).toMatch(/^[A-Z]{3}$/)
    }
  })

  it('stays small', () => {
    expect(geoJson.length).toBeLessThan(300_000)
  })
})
