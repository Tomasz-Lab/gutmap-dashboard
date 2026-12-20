// Pure helpers that turn engine results + lookups into widget props and filter chips.
import { enaBrowserUrl, pubmedUrl, UNKNOWN, type FacetOption } from '../../components/filters'
import type { MultiSelectGroup, MultiSelectOption } from '../../components/filters'
import { formatRangeValue, type RangeHistogram } from '../../components/filters'
import type { FieldFilter, FilterState, Histogram } from '../../engine'
import type { DashboardLookups } from '../../state'
import type { ColumnInfo, StudyLookup } from '../../worker/protocol'

/** Sidebar filters in display order. */
export const FILTER_FIELDS = {
  age: 'age_years',
  sex: 'sex',
  bmi: 'bmi',
  country: 'country_iso3',
  health: 'health_label',
  antibiotics: 'antibiotics',
  study: 'study_accession',
  depth: 'read_count',
} as const

/** Display names of the filter fields (chips, labels). */
export const FIELD_LABELS: Record<string, string> = {
  age_years: 'Age',
  sex: 'Sex',
  bmi: 'BMI',
  continent: 'Continent',
  country: 'Country',
  country_iso3: 'Country',
  health_label: 'Health state',
  antibiotics: 'Antibiotics',
  study_accession: 'Study',
  read_count: 'Depth',
}

/** "female" -> "Female", "population-based cohort" -> "Population-based cohort". */
export function capitalize(text: string): string {
  return text === '' ? text : text[0]!.toUpperCase() + text.slice(1)
}

/** Count of each dictionary value under the other filters (`results.facets[col]`). */
function facetCounts(
  column: ColumnInfo,
  facet: ArrayLike<number> | undefined,
): Map<string, number> {
  const counts = new Map<string, number>()
  ;(column.values ?? []).forEach((value, code) => counts.set(value, facet?.[code] ?? 0))
  return counts
}

const byLabel = (a: { label?: string; value: string }, b: { label?: string; value: string }) =>
  (a.label ?? a.value).localeCompare(b.label ?? b.value)

/** Checkbox options of a categorical column, in dictionary order; `unknown` is always listed. */
export function checkboxOptions(
  column: ColumnInfo,
  facet: ArrayLike<number> | undefined,
): FacetOption[] {
  const counts = facetCounts(column, facet)
  const options = [...counts].map(([value, count]) => ({ value, label: capitalize(value), count }))
  if (!counts.has(UNKNOWN)) options.push({ value: UNKNOWN, label: 'Unknown', count: 0 })
  return options
}

export interface GroupedOptions {
  groups: MultiSelectGroup[]
  options: MultiSelectOption[]
}

/** Continents in display order. */
const CONTINENT_ORDER = ['Africa', 'Asia', 'Europe', 'North America', 'South America', 'Oceania']

/**
 * Countries (`country_iso3`) grouped by continent, labelled with their display name from
 * `countries.json`. Codes missing from the lookup keep their code as label and no group;
 * `unknown` is listed after the groups.
 */
export function countryOptions(
  column: ColumnInfo,
  facet: ArrayLike<number> | undefined,
  lookups: DashboardLookups | null,
): GroupedOptions {
  const byIso = new Map((lookups?.countries ?? []).map((c) => [c.iso3, c]))
  const options: MultiSelectOption[] = []
  const continents = new Set<string>()
  for (const [value, count] of facetCounts(column, facet)) {
    if (value === UNKNOWN) {
      options.push({ value, label: 'Unknown', count })
      continue
    }
    const country = byIso.get(value)
    const group = country && country.continent !== UNKNOWN ? country.continent : undefined
    if (group) continents.add(group)
    options.push({ value, label: country?.name ?? value, count, ...(group ? { group } : {}) })
  }
  const order = (c: string) => {
    const i = CONTINENT_ORDER.indexOf(c)
    return i === -1 ? CONTINENT_ORDER.length : i
  }
  const groups = [...continents]
    .sort((a, b) => order(a) - order(b) || a.localeCompare(b))
    .map((c) => ({ id: c, label: c }))
  return { groups, options: options.sort(byLabel) }
}

/** Health labels grouped by `health_group`, in the vocabulary's group order. */
export function healthOptions(
  column: ColumnInfo,
  facet: ArrayLike<number> | undefined,
  lookups: DashboardLookups | null,
): GroupedOptions {
  const vocabulary = lookups?.health ?? { groups: [], labels: [] }
  const groupOf = new Map(vocabulary.labels.map((l) => [l.label, l.group]))
  const used = new Set<string>()
  const options: MultiSelectOption[] = []
  for (const [value, count] of facetCounts(column, facet)) {
    const group = groupOf.get(value)
    if (group) used.add(group)
    options.push({
      value,
      label: value === UNKNOWN ? 'Unknown' : capitalize(value),
      count,
      ...(group ? { group } : {}),
    })
  }
  const groups = vocabulary.groups.filter((g) => used.has(g.id))
  return { groups, options: options.sort(byLabel) }
}

/** `Author_2022 (PRJEB123)` -> `PRJEB123`; `null` when the name has no trailing accession. */
export function accessionOfDataset(dataset: string): string | null {
  const m = /\(([^()]+)\)\s*$/.exec(dataset)
  return m ? m[1]!.trim() : null
}

/** Study display names by accession, from the `dataset` dictionary. */
export function studyNames(dataset: ColumnInfo | undefined): Map<string, string> {
  const names = new Map<string, string>()
  for (const name of dataset?.values ?? []) {
    const accession = accessionOfDataset(name)
    if (accession && !names.has(accession)) names.set(accession, name)
  }
  return names
}

/**
 * Studies (`study_accession`) labelled with their dataset name and linked to their ENA record
 * and, when the study has a PMID, its PubMed page (`studies` from the worker, #89).
 */
export function studyOptions(
  column: ColumnInfo,
  facet: ArrayLike<number> | undefined,
  names: Map<string, string>,
  studies: StudyLookup = {},
): MultiSelectOption[] {
  const options: MultiSelectOption[] = []
  for (const [value, count] of facetCounts(column, facet)) {
    if (value === UNKNOWN) {
      options.push({ value, label: 'Unknown', count })
      continue
    }
    const study = studies[value]
    const links = [
      { label: 'ENA', href: enaBrowserUrl(value), ariaLabel: `ENA record for ${value}` },
    ]
    if (study?.pmid)
      links.push({
        label: 'PubMed',
        href: pubmedUrl(study.pmid),
        ariaLabel: `PubMed ${study.pmid}`,
      })
    const label = names.get(value) ?? study?.dataset ?? value
    options.push({ value, label, count, links })
  }
  return options.sort(byLabel)
}

/** Engine histogram as plain arrays for the range widget. */
export function toRangeHistogram(histogram: Histogram | undefined): RangeHistogram | undefined {
  if (!histogram) return undefined
  return { edges: Array.from(histogram.edges), counts: Array.from(histogram.counts) }
}

/** Value text of a set option for chips (country names, study names, capitalised labels). */
export interface ChipLabels {
  countries: Map<string, string>
  studies: Map<string, string>
}

export function chipLabels(lookups: DashboardLookups | null, dataset?: ColumnInfo): ChipLabels {
  return {
    countries: new Map((lookups?.countries ?? []).map((c) => [c.iso3, c.name])),
    studies: studyNames(dataset),
  }
}

export interface Chip {
  /** Stable key (`field` or `field=value`). */
  key: string
  field: string
  /** Visible text, e.g. "Sex: Female" or "Age: 20–60". */
  label: string
  /** The filters after removing this chip. */
  remove: FieldFilter | null
}

function valueText(field: string, value: string, labels: ChipLabels): string {
  if (value === UNKNOWN) return 'Unknown'
  if (field === 'country_iso3') return labels.countries.get(value) ?? value
  if (field === 'study_accession') return labels.studies.get(value) ?? value
  return capitalize(value)
}

const LOG_FIELDS = new Set(['read_count'])

/** "20–60", "≥ 20", "≤ 60", "any"; with "· no unknown" when unknown rows are dropped. */
export function rangeText(field: string, filter: Extract<FieldFilter, { kind: 'range' }>): string {
  const fmt = (n: number) => formatRangeValue(n, LOG_FIELDS.has(field) ? 'log' : 'linear')
  const { min, max } = filter
  let text: string
  if (min !== undefined && max !== undefined) text = `${fmt(min)}–${fmt(max)}`
  else if (min !== undefined) text = `≥ ${fmt(min)}`
  else if (max !== undefined) text = `≤ ${fmt(max)}`
  else text = 'known only'
  if (!filter.includeUnknown && (min !== undefined || max !== undefined)) text += ', no unknown'
  return text
}

/** One chip per selected set value and one per range, in the sidebar's field order. */
export function activeChips(
  filters: FilterState,
  labels: ChipLabels,
  fieldLabels: Record<string, string> = FIELD_LABELS,
): Chip[] {
  const order: string[] = Object.values(FILTER_FIELDS)
  const fields = Object.keys(filters).sort((a, b) => {
    const ia = order.indexOf(a)
    const ib = order.indexOf(b)
    return (ia === -1 ? order.length : ia) - (ib === -1 ? order.length : ib)
  })
  const chips: Chip[] = []
  for (const field of fields) {
    const filter = filters[field]!
    const name = fieldLabels[field] ?? field
    if (filter.kind === 'set') {
      for (const value of filter.values) {
        const rest = filter.values.filter((v) => v !== value)
        chips.push({
          key: `${field}=${value}`,
          field,
          label: `${name}: ${valueText(field, value, labels)}`,
          remove: rest.length > 0 ? { kind: 'set', values: rest } : null,
        })
      }
    } else if (filter.min !== undefined || filter.max !== undefined || !filter.includeUnknown) {
      chips.push({ key: field, field, label: `${name}: ${rangeText(field, filter)}`, remove: null })
    }
  }
  return chips
}
