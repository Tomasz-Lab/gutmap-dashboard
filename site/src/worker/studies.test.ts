// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { categoricalColumn, createDataset, numericColumn, textColumn } from '../engine'
import { buildStudyLookup, mostFrequent } from './studies'

describe('buildStudyLookup', () => {
  it('maps each study to its dataset name, PMID and year', () => {
    const lookup = buildStudyLookup(
      createDataset([
        categoricalColumn('study_accession', ['PRJ1', 'PRJ1', 'PRJ1', 'PRJ2', 'PRJ3', null]),
        categoricalColumn('dataset', ['A (PRJ1)', 'A (PRJ1)', null, 'B (PRJ2)', null, 'X']),
        // PRJ1: 200 twice, 100 once -> 200; PRJ2 none; PRJ3 one.
        textColumn('paper_pmid', ['200', '100', '200', '', '300', '999']),
        numericColumn('pub_year', [2020, 2020, 2019, null, 2021, 2000]),
      ]),
    )
    expect(lookup).toEqual({
      PRJ1: { dataset: 'A (PRJ1)', pmid: '200', pubYear: 2020 },
      PRJ2: { dataset: 'B (PRJ2)', pmid: null, pubYear: null },
      PRJ3: { dataset: null, pmid: '300', pubYear: 2021 },
    })
  })

  it('breaks PMID ties with the smallest (numeric) PMID', () => {
    const lookup = buildStudyLookup(
      createDataset([
        categoricalColumn('study_accession', ['PRJ1', 'PRJ1', 'PRJ1', 'PRJ1']),
        textColumn('paper_pmid', ['1000', '99', '99', '1000']),
      ]),
    )
    expect(lookup.PRJ1?.pmid).toBe('99')
  })

  it('treats "unknown" or empty PMIDs as no PMID', () => {
    const lookup = buildStudyLookup(
      createDataset([
        categoricalColumn('study_accession', ['PRJ1', 'PRJ1']),
        textColumn('paper_pmid', ['unknown', '']),
      ]),
    )
    expect(lookup.PRJ1).toEqual({ dataset: null, pmid: null, pubYear: null })
  })

  it('returns an empty lookup without a study column', () => {
    expect(buildStudyLookup(createDataset([textColumn('paper_pmid', ['1'])]))).toEqual({})
  })
})

describe('mostFrequent', () => {
  it('returns null for no values', () => {
    expect(mostFrequent(new Map())).toBeNull()
  })
})
