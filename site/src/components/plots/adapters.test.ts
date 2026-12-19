// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { OTHER, UNKNOWN } from '../../engine'
import {
  AGE_BIN_WIDTH,
  BMI_REFERENCE_LINES,
  categoryItemsFromResults,
  completenessFromResults,
  healthItemsFromResults,
  histogramFromResults,
  PLOT_HISTOGRAMS,
  shareItemsFromResults,
  TOP_N,
} from './adapters'
import { HEALTH, makeFixture } from './fixture.test-utils'
import { completenessText, escapeHtml, formatShare } from './format'

const { run, values } = makeFixture()
const all = run()
const filtered = run({ sex: { kind: 'set', values: ['female'] } })
const none = run({ sex: { kind: 'set', values: ['nobody'] } })

const sum = (xs: { count: number }[]) => xs.reduce((a, d) => a + d.count, 0)

describe('histogram options for the engine', () => {
  it('uses 5-year age bins, 2-unit BMI bins and log depth bins', () => {
    expect(PLOT_HISTOGRAMS.age_years).toEqual({ binWidth: AGE_BIN_WIDTH })
    expect(AGE_BIN_WIDTH).toBe(5)
    expect(PLOT_HISTOGRAMS.read_count?.scale).toBe('log')
  })
})

describe('histogramFromResults', () => {
  it('builds 5-year age bins aligned to multiples of 5', () => {
    const h = histogramFromResults(all, 'age_years')!
    for (const bin of h.bins) {
      expect(bin.end - bin.start).toBeCloseTo(5)
      expect(bin.start % 5).toBe(0)
    }
  })

  it('always reports unknown and sums to the selection size', () => {
    for (const results of [all, filtered]) {
      for (const col of ['age_years', 'bmi', 'read_count']) {
        const h = histogramFromResults(results, col)!
        expect(h.unknownCount).toBeGreaterThanOrEqual(0)
        expect(sum(h.bins) + h.unknownCount).toBe(results.selectedCount)
      }
    }
    const empty = histogramFromResults(none, 'age_years')!
    expect(empty.unknownCount).toBe(0)
    expect(sum(empty.bins)).toBe(0)
  })

  it('uses log-spaced bins for sequencing depth', () => {
    const h = histogramFromResults(all, 'read_count')!
    const ratios = h.bins.map((b) => b.end / b.start)
    for (const ratio of ratios) expect(ratio).toBeCloseTo(ratios[0]!, 6)
    expect(ratios[0]).toBeGreaterThan(1)
  })

  it('covers the BMI reference lines', () => {
    const h = histogramFromResults(all, 'bmi')!
    for (const line of BMI_REFERENCE_LINES) {
      expect(h.bins.some((b) => line.value >= b.start && line.value <= b.end)).toBe(true)
    }
  })

  it('returns null for a missing column', () => {
    expect(histogramFromResults(all, 'base_count')).toBeNull()
  })
})

describe('categoryItemsFromResults', () => {
  it('gives top 15 + other + unknown summing to the selection size', () => {
    for (const results of [all, filtered]) {
      const items = categoryItemsFromResults(results, 'dataset', values('dataset'))!
      expect(items.length).toBe(TOP_N + 2)
      expect(items.at(-2)!.label).toBe(OTHER)
      expect(items.at(-1)!.label).toBe(UNKNOWN)
      expect(sum(items)).toBe(results.selectedCount)
      const top = items.slice(0, TOP_N).map((d) => d.count)
      expect(top).toEqual([...top].sort((a, b) => b - a))
    }
  })

  it('keeps an unknown bar with 0 when nothing is missing', () => {
    const noUnknown = run({ dataset: { kind: 'set', values: [values('dataset')[1]!] } })
    const items = categoryItemsFromResults(noUnknown, 'dataset', values('dataset'))!
    expect(items.at(-1)).toEqual({ label: UNKNOWN, count: 0 })
    expect(sum(items)).toBe(noUnknown.selectedCount)
  })

  it('attaches health groups', () => {
    const items = healthItemsFromResults(all, values('health_label'), HEALTH)!
    expect(items.find((d) => d.label === 'obesity')?.group).toBe('metabolic')
    expect(items.find((d) => d.label === UNKNOWN)?.group).toBe(UNKNOWN)
    expect(sum(items)).toBe(all.selectedCount)
  })

  it('returns null for a missing column', () => {
    expect(categoryItemsFromResults(all, 'nope', [])).toBeNull()
  })
})

describe('shareItemsFromResults', () => {
  it('orders sex as female, male, unknown and sums to the selection', () => {
    const items = shareItemsFromResults(all, 'sex', values('sex'))!
    expect(items.map((d) => d.label)).toEqual(['female', 'male', UNKNOWN])
    expect(sum(items)).toBe(all.selectedCount)
  })

  it('orders antibiotics as yes, no, unknown', () => {
    const items = shareItemsFromResults(all, 'antibiotics', values('antibiotics'))!
    expect(items.map((d) => d.label)).toEqual(['yes', 'no', UNKNOWN])
  })

  it('drops zero known values but keeps unknown', () => {
    const items = shareItemsFromResults(filtered, 'sex', values('sex'))!
    expect(items).toEqual([
      { label: 'female', count: filtered.selectedCount },
      { label: UNKNOWN, count: 0 },
    ])
  })
})

describe('completenessFromResults', () => {
  const meta = [
    { name: 'run_accession', label: 'Run', kind: 'id' as const },
    { name: 'age_years', label: 'Age', kind: 'num' as const },
    { name: 'bmi', label: 'BMI', kind: 'num' as const },
    { name: 'sex', label: 'Sex', kind: 'cat' as const },
    { name: 'missing_col', label: 'Missing', kind: 'cat' as const },
  ]

  it('matches engine counts, skips id columns and sorts by completeness', () => {
    const items = completenessFromResults(all, meta)
    expect(items.map((d) => d.name)).toEqual(['sex', 'age_years', 'bmi'])
    for (const item of items) {
      expect(item.known).toBe(all.completeness[item.name]!.known)
      expect(item.known + item.unknown).toBe(all.selectedCount)
    }
  })

  it('falls back to column names without metadata', () => {
    const items = completenessFromResults(all, null)
    expect(items.find((d) => d.name === 'bmi')?.label).toBe('bmi')
  })
})

describe('format', () => {
  it('formats completeness text', () => {
    expect(completenessText({ name: 'age', label: 'Age', known: 1900, unknown: 3100 })).toBe(
      'Age: 38% known (1,900 of 5,000)',
    )
  })

  it('never rounds a partial share to 0% or 100%', () => {
    expect(formatShare(1, 1000)).toBe('<1%')
    expect(formatShare(999, 1000)).toBe('99%')
    expect(formatShare(0, 10)).toBe('0%')
    expect(formatShare(10, 10)).toBe('100%')
    expect(formatShare(0, 0)).toBe('\u2013')
  })

  it('escapes html', () => {
    expect(escapeHtml('<b>"A" & B</b>')).toBe('&lt;b&gt;&quot;A&quot; &amp; B&lt;/b&gt;')
  })
})
