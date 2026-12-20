import { describe, expect, it } from 'vitest'
import type { DashboardLookups } from '../../state'
import type { ColumnInfo } from '../../worker/protocol'
import {
  accessionOfDataset,
  activeChips,
  checkboxOptions,
  chipLabels,
  countryOptions,
  healthOptions,
  rangeText,
  studyNames,
  studyOptions,
} from './model'

const cat = (name: string, values: string[]): ColumnInfo => ({ name, kind: 'cat', values })

const lookups: DashboardLookups = {
  countries: [
    { iso3: 'SWE', name: 'Sweden', continent: 'Europe' },
    { iso3: 'MDG', name: 'Madagascar', continent: 'Africa' },
    { iso3: 'DEU', name: 'Germany', continent: 'Europe' },
  ],
  health: {
    groups: [
      { id: 'healthy', label: 'Healthy / control' },
      { id: 'cancer', label: 'Cancer' },
      { id: 'unknown', label: 'Unknown' },
    ],
    labels: [
      { label: 'healthy', group: 'healthy' },
      { label: 'adenoma', group: 'cancer' },
      { label: 'unknown', group: 'unknown' },
    ],
  },
  columns: null,
}

describe('options', () => {
  it('lists checkbox values with facet counts and always unknown', () => {
    expect(checkboxOptions(cat('sex', ['unknown', 'female']), [4, 7])).toEqual([
      { value: 'unknown', label: 'Unknown', count: 4 },
      { value: 'female', label: 'Female', count: 7 },
    ])
    expect(checkboxOptions(cat('abx', ['yes']), [2])).toContainEqual({
      value: 'unknown',
      label: 'Unknown',
      count: 0,
    })
  })

  it('groups countries by continent and labels them by name', () => {
    const { groups, options } = countryOptions(
      cat('country_iso3', ['unknown', 'SWE', 'MDG', 'DEU', 'ZZZ']),
      [1, 2, 3, 4, 5],
      lookups,
    )
    expect(groups.map((g) => g.id)).toEqual(['Africa', 'Europe'])
    expect(options).toEqual([
      { value: 'DEU', label: 'Germany', count: 4, group: 'Europe' },
      { value: 'MDG', label: 'Madagascar', count: 3, group: 'Africa' },
      { value: 'SWE', label: 'Sweden', count: 2, group: 'Europe' },
      { value: 'unknown', label: 'Unknown', count: 1 },
      { value: 'ZZZ', label: 'ZZZ', count: 5 },
    ])
  })

  it('groups health labels in vocabulary order', () => {
    const { groups, options } = healthOptions(
      cat('health_label', ['unknown', 'healthy', 'adenoma']),
      undefined,
      lookups,
    )
    expect(groups.map((g) => g.id)).toEqual(['healthy', 'cancer', 'unknown'])
    expect(options.map((o) => [o.value, o.group, o.count])).toEqual([
      ['adenoma', 'cancer', 0],
      ['healthy', 'healthy', 0],
      ['unknown', 'unknown', 0],
    ])
  })

  it('names studies after their dataset and links them to ENA and PubMed', () => {
    expect(accessionOfDataset('Author_2022 (PRJEB123)')).toBe('PRJEB123')
    expect(accessionOfDataset('no accession')).toBeNull()
    const names = studyNames(cat('dataset', ['unknown', 'Synth_2023 (PRJSYN1)']))
    const ena = (acc: string) => ({
      label: 'ENA',
      href: `https://www.ebi.ac.uk/ena/browser/view/${acc}`,
      ariaLabel: `ENA record for ${acc}`,
    })
    const options = studyOptions(
      cat('study_accession', ['unknown', 'PRJSYN1', 'PRJSYN2', 'PRJSYN3']),
      [1, 2, 3, 4],
      names,
      {
        PRJSYN1: { dataset: 'Synth_2023 (PRJSYN1)', pmid: '99000001', pubYear: 2023 },
        PRJSYN2: { dataset: null, pmid: null, pubYear: null },
        PRJSYN3: { dataset: 'Other_2020 (PRJSYN3)', pmid: null, pubYear: 2020 },
      },
    )
    expect(options).toEqual([
      { value: 'PRJSYN3', label: 'Other_2020 (PRJSYN3)', count: 4, links: [ena('PRJSYN3')] },
      { value: 'PRJSYN2', label: 'PRJSYN2', count: 3, links: [ena('PRJSYN2')] },
      {
        value: 'PRJSYN1',
        label: 'Synth_2023 (PRJSYN1)',
        count: 2,
        links: [
          ena('PRJSYN1'),
          {
            label: 'PubMed',
            href: 'https://pubmed.ncbi.nlm.nih.gov/99000001/',
            ariaLabel: 'PubMed 99000001',
          },
        ],
      },
      { value: 'unknown', label: 'Unknown', count: 1 },
    ])
  })
})

describe('chips', () => {
  it('makes one chip per set value and per range, in sidebar order', () => {
    const labels = chipLabels(lookups, cat('dataset', ['Synth (PRJSYN1)']))
    const chips = activeChips(
      {
        study_accession: { kind: 'set', values: ['PRJSYN1'] },
        country_iso3: { kind: 'set', values: ['SWE', 'unknown'] },
        age_years: { kind: 'range', min: 20, max: 60, includeUnknown: true },
        sex: { kind: 'set', values: [] },
        bmi: { kind: 'range', includeUnknown: true },
      },
      labels,
    )
    expect(chips.map((c) => c.label)).toEqual([
      'Age: 20–60',
      'Country: Sweden',
      'Country: Unknown',
      'Study: Synth (PRJSYN1)',
    ])
    expect(chips[1]!.remove).toEqual({ kind: 'set', values: ['unknown'] })
    expect(chips[0]!.remove).toBeNull()
    expect(chips[3]!.remove).toBeNull()
  })

  it('describes ranges', () => {
    const r = (min?: number, max?: number, includeUnknown = true) => ({
      kind: 'range' as const,
      includeUnknown,
      ...(min === undefined ? {} : { min }),
      ...(max === undefined ? {} : { max }),
    })
    expect(rangeText('age_years', r(20))).toBe('≥ 20')
    expect(rangeText('age_years', r(undefined, 60, false))).toBe('≤ 60, no unknown')
    expect(rangeText('age_years', r(undefined, undefined, false))).toBe('known only')
    expect(rangeText('read_count', r(1_000_000))).toBe('≥ 1M')
  })
})
