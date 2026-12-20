import { describe, expect, it } from 'vitest'
import { categorySummary, histogramSummary } from './summaries'

const fmt = (n: number) => String(n)

describe('histogramSummary', () => {
  it('names the range with samples, the fullest bin and the unknowns', () => {
    const bins = [
      { start: 10, end: 20, count: 0 },
      { start: 20, end: 30, count: 1200 },
      { start: 30, end: 40, count: 3 },
      { start: 40, end: 50, count: 0 },
    ]
    expect(histogramSummary(bins, 4547, fmt)).toBe(
      'Values from 20 to 40. Most samples in 20\u201330 (1,200). 4,547 unknown.',
    )
  })

  it('says so when no sample has a value', () => {
    expect(histogramSummary([{ start: 0, end: 1, count: 0 }], 5, fmt)).toBe(
      'No samples with a value. 5 unknown.',
    )
  })
})

describe('categorySummary', () => {
  it('lists every bar with its count, prettifying other and unknown', () => {
    const items = [
      { label: 'HIV infection', count: 574 },
      { label: 'other', count: 165 },
      { label: 'unknown', count: 64 },
    ]
    expect(categorySummary(items, (l) => l)).toBe('HIV infection 574; Other 165; Unknown 64.')
  })

  it('is empty without items', () => {
    expect(categorySummary([])).toBe('')
  })
})
