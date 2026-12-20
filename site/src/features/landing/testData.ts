// Small fixtures for the landing tests (fake data, same shapes as the pipeline output).
import type { CountryGeometry } from './atlas/model'
import type { LandingData, Summary } from './summary'

const square = (lon: number, lat: number, d = 10): number[][][] => [
  [
    [lon, lat],
    [lon + d, lat],
    [lon + d, lat + d],
    [lon, lat + d],
    [lon, lat],
  ],
]

export const GEO: CountryGeometry = {
  features: [
    {
      properties: { iso3: 'DEU', name: 'Germany', cp: [10, 51] },
      geometry: { type: 'Polygon', coordinates: square(5, 46) },
    },
    {
      properties: { iso3: 'USA', name: 'United States', cp: [-100, 40] },
      geometry: { type: 'Polygon', coordinates: square(-110, 30, 30) },
    },
    {
      properties: { iso3: 'BRA', name: 'Brazil', cp: [-50, -10] },
      geometry: { type: 'Polygon', coordinates: square(-60, -20, 20) },
    },
    {
      properties: { iso3: 'ATA', name: 'Antarctica' },
      geometry: { type: 'Polygon', coordinates: square(0, -80) },
    },
  ],
}

export const SUMMARY: Summary = {
  schema_version: 1,
  data_version: 'synthetic-test',
  source: 'synthetic',
  samples: 6,
  studies: 2,
  countries: 2,
  continents: 2,
  per_country: [
    { iso3: 'DEU', name: 'Germany', continent: 'Europe', samples: 3, studies: 2 },
    {
      iso3: 'USA',
      name: 'United States of America',
      continent: 'North America',
      samples: 2,
      studies: 1,
    },
  ],
  unknown_country_samples: 1,
}

const H = (healthy: number, cancer = 0, unknown = 0) => [
  healthy,
  0,
  0,
  0,
  0,
  cancer,
  0,
  0,
  0,
  unknown,
]

export const LANDING: LandingData = {
  schema_version: 1,
  data_version: 'synthetic-test',
  source: 'synthetic',
  samples: 6,
  bases: 3_000_000_000_000,
  bases_unknown_samples: 0,
  unknown_study_samples: 0,
  health_groups: [
    'healthy',
    'population',
    'metabolic',
    'gi_ibd',
    'infection',
    'cancer',
    'neurological',
    'infant_preterm',
    'other_disease',
    'unknown',
  ],
  sex_values: ['female', 'male', 'unknown'],
  studies: [
    {
      accession: 'PRJ1',
      dataset: 'First (PRJ1)',
      pmid: '1',
      pub_year: 2015,
      samples: 4,
      bases: 2_000_000_000_000,
      health: H(3, 0, 1),
      countries: [
        ['DEU', 2, H(2)],
        ['USA', 1, H(1)],
      ],
      unknown_country_samples: 1,
    },
    {
      accession: 'PRJ2',
      dataset: null,
      pmid: null,
      pub_year: null,
      samples: 2,
      bases: 1_000_000_000_000,
      health: H(0, 2),
      countries: [
        ['DEU', 1, H(0, 1)],
        ['USA', 1, H(0, 1)],
      ],
      unknown_country_samples: 0,
    },
  ],
  points: {
    cap: 8000,
    count: 6,
    isos: ['DEU', 'USA', 'unknown'],
    health_labels: ['colorectal cancer', 'healthy', 'unknown'],
    run: ['R1', 'R2', 'R3', 'R4', 'R5', 'R6'],
    study: [0, 0, 1, 0, 1, 0],
    country: [0, 0, 0, 1, 1, 2],
    health: [0, 0, 5, 0, 5, 9],
    label: [1, 1, 0, 1, 0, 2],
    sex: [0, 1, 2, 0, 1, 2],
    age: [30, 41.5, null, 2, 60, null],
  },
}
