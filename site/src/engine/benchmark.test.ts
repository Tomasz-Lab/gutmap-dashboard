// @vitest-environment node
// Performance regression test (ADR 0004: < 20 ms per update on a laptop). The assertion is loose
// so shared CI runners are not flaky; the measured times are logged for comparison.
import { describe, expect, it } from 'vitest'
import {
  categoricalColumn,
  createDataset,
  createFilterEngine,
  numericColumn,
  textColumn,
  type Column,
  type FilterState,
} from '.'

const ROWS = 100_000
const BUDGET_MS = 150

function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

function syntheticDataset() {
  const rand = rng(7)
  const cat = (name: string, cardinality: number, unknownShare: number): Column => {
    const values = Array.from({ length: cardinality }, (_, i) => `${name}_${i}`)
    const raw = new Array<string>(ROWS)
    for (let i = 0; i < ROWS; i++) {
      raw[i] = rand() < unknownShare ? 'unknown' : values[Math.floor(rand() ** 2 * cardinality)]!
    }
    return categoricalColumn(name, raw)
  }
  const num = (name: string, scale: number, unknownShare: number, float64 = false): Column => {
    const raw = new Float64Array(ROWS)
    for (let i = 0; i < ROWS; i++) raw[i] = rand() < unknownShare ? NaN : rand() * scale
    return numericColumn(name, raw, float64)
  }
  const ids = Array.from({ length: ROWS }, (_, i) => `SRRSYN${i}`)
  const text = Array.from({ length: ROWS }, (_, i) => (i % 3 === 0 ? '' : `${i}`))
  const columns: Column[] = [
    textColumn('run_accession', ids, 'id'),
    textColumn('sample_accession', ids, 'id'),
    textColumn('paper_pmid', text),
    textColumn('subject_id', text),
    cat('study_accession', 1500, 0),
    cat('dataset', 1500, 0),
    cat('country_iso3', 90, 0.2),
    cat('country', 90, 0.2),
    cat('continent', 6, 0.2),
    cat('sex', 2, 0.5),
    cat('health_label', 120, 0.3),
    cat('health_group', 12, 0.3),
    cat('antibiotics', 2, 0.6),
    cat('age_category', 6, 0.5),
    cat('instrument_model', 40, 0.05),
    cat('library_layout', 2, 0.01),
    num('age_years', 100, 0.55),
    num('bmi', 50, 0.7),
    num('pub_year', 20, 0.1),
    num('read_count', 1e8, 0.05, true),
    num('base_count', 1e10, 0.05, true),
  ]
  for (const extra of ['diet', 'smoker', 'alcohol', 'lifestyle', 'body_site', 'premature']) {
    columns.push(cat(extra, 5, 0.8))
  }
  return createDataset(columns)
}

describe('filter engine benchmark', () => {
  it(`evaluates ${ROWS} rows within budget`, () => {
    const ds = syntheticDataset()
    const engine = createFilterEngine(ds)
    const updates: FilterState[] = [
      {},
      { sex: { kind: 'set', values: ['sex_0'] } },
      {
        sex: { kind: 'set', values: ['sex_0'] },
        continent: { kind: 'set', values: ['continent_1'] },
      },
      {
        sex: { kind: 'set', values: ['sex_0'] },
        continent: { kind: 'set', values: ['continent_1', 'continent_2'] },
        age_years: { kind: 'range', min: 18, max: 65, includeUnknown: true },
      },
      {
        sex: { kind: 'set', values: ['sex_0'] },
        continent: { kind: 'set', values: ['continent_1', 'continent_2'] },
        age_years: { kind: 'range', min: 18, max: 65, includeUnknown: true },
        bmi: { kind: 'range', min: 18.5, max: 30, includeUnknown: false },
        health_group: { kind: 'set', values: ['health_group_0', 'unknown'] },
        antibiotics: { kind: 'set', values: ['antibiotics_0'] },
        read_count: { kind: 'range', min: 1e6, includeUnknown: false },
      },
    ]
    engine.evaluate(updates[4]!) // warm-up (JIT)
    const times: number[] = []
    for (let round = 0; round < 4; round++) {
      for (const f of updates) {
        // Change one filter every update so cached masks are rebuilt like in the UI.
        const changed: FilterState = {
          ...f,
          pub_year: { kind: 'range', min: round, includeUnknown: true },
        }
        const t0 = performance.now()
        const r = engine.evaluate(changed)
        times.push(performance.now() - t0)
        expect(r.total).toBe(ROWS)
      }
    }
    times.sort((a, b) => a - b)
    const median = times[Math.floor(times.length / 2)]!
    const max = times[times.length - 1]!
    console.log(
      `[benchmark] filter engine, ${ROWS} rows × ${ds.columns.length} columns: ` +
        `median ${median.toFixed(1)} ms, max ${max.toFixed(1)} ms over ${times.length} updates`,
    )
    expect(median).toBeLessThan(BUDGET_MS)
  })
})
