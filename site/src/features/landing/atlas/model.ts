// The atlas model: country geometry joined with `summary.json` and `landing.json`. Pure data,
// no DOM; the scene (scene.ts) lays it out for a canvas size.
import type { LandingData, StudyRecord, Summary } from '../summary'
import { categoryOfGroup, HEALTH_CATEGORIES, N_LEVELS } from './palette'
import { project } from '../../../lib/geo/projection'

interface CountryFeature {
  properties: { iso3: string; name: string; cp?: [number, number] }
  geometry:
    | { type: 'Polygon'; coordinates: number[][][] }
    | { type: 'MultiPolygon'; coordinates: number[][][][] }
}

/** `public/geo/countries-110m.json` (shared with the dashboard's map). */
export interface CountryGeometry {
  features: CountryFeature[]
}

export interface StudyShare {
  /** Index into `AtlasModel.studies`. */
  study: number
  samples: number
}

export interface AtlasCountry {
  iso3: string
  name: string
  continent: string
  /** Samples from this country (full count). */
  samples: number
  /** Viridis step of the land cells (log scale), -1 for countries without samples. */
  level: number
  /** Studies that sampled this country, largest first. */
  studies: StudyShare[]
  /** Samples per health category (palette.HEALTH_CATEGORIES). */
  health: number[]
  /** Label anchor (lon, lat). */
  anchor: [number, number]
  /** Polygons → rings → projected points (unit coordinates, y up). */
  rings: [number, number][][][]
}

export interface AtlasStudy extends StudyRecord {
  /** Display title: the dataset name without a trailing "(accession)". */
  title: string
  /** Samples per health category. */
  categories: number[]
  /** Health categories per country: iso3 → counts. */
  countryCategories: Map<string, number[]>
}

export interface AtlasPoints {
  count: number
  run: string[]
  /** Index into `AtlasModel.studies`, -1 for an unknown study. */
  study: Int32Array
  /** Index into `AtlasModel.countries`, -1 when the country is unknown or has no geometry. */
  country: Int32Array
  /** Health category. */
  category: Uint8Array
  label: string[]
  sex: string[]
  age: (number | null)[]
}

export interface AtlasTotals {
  samples: number
  studies: number
  countries: number
  /** Bases sequenced, `null` without `landing.json`. */
  bases: number | null
}

export interface AtlasModel {
  countries: AtlasCountry[]
  countryIndex: Map<string, number>
  studies: AtlasStudy[]
  points: AtlasPoints
  totals: AtlasTotals
  /** Largest per-country sample count. */
  maxSamples: number
  /** Samples whose country is unknown (counted, not mapped). */
  unknownCountrySamples: number
  /** Samples from countries without a shape in the geometry (counted, not drawn). */
  undrawnCountrySamples: number
  /** Runs without a base count (left out of `totals.bases`). */
  basesUnknownSamples: number
  /** Samples whose study is unknown (counted, not drawn as a colony). */
  unknownStudySamples: number
  /** True when `landing.json` holds fewer points than samples (the deepest zoom is a subset). */
  capped: boolean
  source: 'synthetic' | 'real'
}

function toCategories(groups: string[], counts: number[]): number[] {
  const out = new Array<number>(HEALTH_CATEGORIES.length).fill(0)
  counts.forEach((n, g) => {
    out[categoryOfGroup(groups[g])]! += n
  })
  return out
}

const stripAccession = (dataset: string | null, accession: string) =>
  (dataset ?? accession).replace(` (${accession})`, '')

/** Joins the geometry with the landing data. Antarctica is left out (outside the plot). */
export function buildAtlasModel(
  geo: CountryGeometry,
  landing: LandingData,
  summary: Summary | null,
): AtlasModel {
  const groups = landing.health_groups
  const studies: AtlasStudy[] = landing.studies.map((s) => ({
    ...s,
    title: stripAccession(s.dataset, s.accession),
    categories: toCategories(groups, s.health),
    countryCategories: new Map(s.countries.map(([iso3, , h]) => [iso3, toCategories(groups, h)])),
  }))

  // Per-country samples: summary.json when present, else the study breakdown.
  const perCountry = new Map<string, { name?: string; continent?: string; samples: number }>()
  if (summary) {
    for (const c of summary.per_country) perCountry.set(c.iso3, { ...c })
  } else {
    for (const s of landing.studies)
      for (const [iso3, n] of s.countries) {
        const rec = perCountry.get(iso3) ?? { samples: 0 }
        rec.samples += n
        perCountry.set(iso3, rec)
      }
  }
  const shares = new Map<string, StudyShare[]>()
  const health = new Map<string, number[]>()
  studies.forEach((s, i) => {
    for (const [iso3, n] of s.countries) {
      if (!shares.has(iso3)) shares.set(iso3, [])
      shares.get(iso3)!.push({ study: i, samples: n })
      const cats = s.countryCategories.get(iso3)!
      const acc = health.get(iso3) ?? new Array<number>(HEALTH_CATEGORIES.length).fill(0)
      cats.forEach((n2, c) => (acc[c]! += n2))
      health.set(iso3, acc)
    }
  })
  const maxSamples = Math.max(1, ...[...perCountry.values()].map((c) => c.samples))

  const countries: AtlasCountry[] = geo.features
    .filter((f) => f.properties.iso3 !== 'ATA')
    .map((f) => {
      const iso3 = f.properties.iso3
      const rec = perCountry.get(iso3)
      const samples = rec?.samples ?? 0
      const polys =
        f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates
      return {
        iso3,
        name: rec?.name ?? f.properties.name,
        continent: rec?.continent ?? '',
        samples,
        level: samples
          ? Math.round((Math.log(samples + 1) / Math.log(maxSamples + 1)) * (N_LEVELS - 1))
          : -1,
        studies: (shares.get(iso3) ?? []).sort(
          (a, b) => b.samples - a.samples || a.study - b.study,
        ),
        health: health.get(iso3) ?? new Array<number>(HEALTH_CATEGORIES.length).fill(0),
        anchor: f.properties.cp ?? [0, 0],
        rings: polys.map((poly) =>
          poly.map((ring) => ring.map(([lon, lat]) => project(lon ?? 0, lat ?? 0))),
        ),
      }
    })
  const countryIndex = new Map(countries.map((c, k) => [c.iso3, k]))
  let undrawnCountrySamples = 0
  for (const [iso3, c] of perCountry)
    if (!countryIndex.has(iso3)) undrawnCountrySamples += c.samples

  const p = landing.points
  const points: AtlasPoints = {
    count: p.count,
    run: p.run,
    study: Int32Array.from(p.study),
    country: Int32Array.from(p.country, (c) => countryIndex.get(p.isos[c] ?? '') ?? -1),
    category: Uint8Array.from(p.health, (g) => categoryOfGroup(groups[g])),
    label: p.label.map((l) => p.health_labels[l] ?? 'unknown'),
    sex: p.sex.map((s) => landing.sex_values[s] ?? 'unknown'),
    age: p.age,
  }

  const knownCountries = new Set<string>()
  for (const s of landing.studies) for (const [iso3] of s.countries) knownCountries.add(iso3)
  const unknownCountrySamples =
    summary?.unknown_country_samples ??
    landing.studies.reduce((n, s) => n + s.unknown_country_samples, 0)

  return {
    countries,
    countryIndex,
    studies,
    points,
    totals: {
      samples: summary?.samples ?? landing.samples,
      studies: summary?.studies ?? landing.studies.length,
      countries: summary?.countries ?? knownCountries.size,
      bases: landing.bases,
    },
    maxSamples,
    unknownCountrySamples,
    unknownStudySamples: landing.unknown_study_samples,
    undrawnCountrySamples,
    basesUnknownSamples: landing.bases_unknown_samples,
    capped: p.count < landing.samples,
    source: landing.source,
  }
}
