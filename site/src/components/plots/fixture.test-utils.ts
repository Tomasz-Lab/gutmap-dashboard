// Small seeded synthetic dataset for plot tests (no real data).
import {
  categoricalColumn,
  createDataset,
  createFilterEngine,
  numericColumn,
  textColumn,
  type FilterState,
  type Results,
} from '../../engine'
import { PLOT_HISTOGRAMS } from './adapters'

function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

export const HEALTH = {
  groups: [
    { id: 'healthy', label: 'Healthy / control' },
    { id: 'metabolic', label: 'Metabolic' },
    { id: 'gi_ibd', label: 'GI / IBD' },
    { id: 'unknown', label: 'Unknown' },
  ],
  labels: [
    { label: 'healthy', group: 'healthy' },
    { label: 'control', group: 'healthy' },
    { label: 'type_2_diabetes', group: 'metabolic' },
    { label: 'obesity', group: 'metabolic' },
    { label: 'crohns_disease', group: 'gi_ibd' },
    { label: 'ulcerative_colitis', group: 'gi_ibd' },
    { label: 'unknown', group: 'unknown' },
  ],
}

export function makeFixture(rows = 2000) {
  const r = rng(42)
  const pick = <T>(xs: readonly T[]) => xs[Math.floor(r() * xs.length)]!
  const n = Array.from({ length: rows }, (_, i) => i)
  const studies = Array.from({ length: 25 }, (_, i) => `Author${i}_2022 (PRJ${1000 + i})`)
  const dataset = createDataset([
    textColumn(
      'run_accession',
      n.map((i) => `SRR${i}`),
      'id',
    ),
    categoricalColumn(
      'dataset',
      n.map(() => (r() < 0.05 ? null : studies[Math.floor(r() ** 2 * 25)])),
    ),
    categoricalColumn(
      'sex',
      n.map(() => pick(['female', 'male', 'female', null])),
    ),
    categoricalColumn(
      'antibiotics',
      n.map(() => pick(['yes', 'no', 'no', 'no', null])),
    ),
    categoricalColumn(
      'health_label',
      n.map(() => pick(HEALTH.labels.map((l) => l.label))),
    ),
    numericColumn(
      'age_years',
      n.map(() => (r() < 0.3 ? null : Math.round(r() * 85 * 10) / 10)),
    ),
    numericColumn(
      'bmi',
      n.map(() => (r() < 0.5 ? null : 15 + r() * 30)),
    ),
    numericColumn(
      'read_count',
      n.map(() => (r() < 0.1 ? null : Math.round(10 ** (5 + r() * 3)))),
      true,
    ),
  ])
  const engine = createFilterEngine(dataset)
  const run = (filters: FilterState = {}): Results =>
    engine.evaluate(filters, { histograms: PLOT_HISTOGRAMS })
  const values = (name: string) => {
    const c = dataset.byName[name]
    if (!c || c.kind !== 'cat') throw new Error(name)
    return c.values
  }
  return { dataset, run, values }
}
