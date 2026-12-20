// The vocabulary of the loaded data that intents are checked against (issue #114): allowed
// values per intent field, display names, numeric extents and the synonym tables resolved
// against the data. Built once per dataset; pure, no React.
import { UNKNOWN } from '../../../engine'
import type { ColumnInfo, StudyLookup } from '../../../worker/protocol'
import {
  ANTIBIOTICS_ALIASES,
  CONTINENT_ALIASES,
  COUNTRY_ALIASES,
  HEALTH_ALIASES,
  HEALTH_GROUP_ALIASES,
  SEX_ALIASES,
  UNKNOWN_ALIASES,
} from './aliases'
import { INTENT_FIELDS, type RangeField, type SetField } from './types'

/** The lookups the vocabulary needs (a subset of `DashboardLookups`). */
export interface VocabularyLookups {
  countries: { iso3: string; name: string; continent: string }[]
  health: { groups: { id: string; label: string }[]; labels: { label: string; group: string }[] }
}

export interface SetFieldVocabulary {
  /** Canonical values, in dictionary order. */
  values: string[]
  /** Display name of each canonical value. */
  labels: Map<string, string>
  /** Lower-cased name/alias -> canonical values it stands for. */
  aliases: Map<string, string[]>
}

export interface RangeFieldVocabulary {
  /** Extent of the known values; `null` when the column has none. */
  extent: { min: number; max: number } | null
  unit: string
}

export interface Vocabulary {
  /** Columns by name, for `sanitizeFilters`. */
  columns: Record<string, ColumnInfo>
  sets: Record<SetField, SetFieldVocabulary>
  ranges: Record<RangeField, RangeFieldVocabulary>
  /** Continent -> its ISO3 codes that are in the `country_iso3` dictionary. */
  continentCountries: Map<string, string[]>
  /** Health group id -> its labels that are in the `health_label` dictionary. */
  groupLabels: Map<string, string[]>
}

/** Lower-case, trim, straight apostrophes, single spaces. */
export function normalizeKey(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replaceAll(/[\u2018\u2019\u02bc`]/g, "'")
    .replaceAll(/\s+/g, ' ')
}

/** `Author_2022 (PRJEB123)` -> `PRJEB123`; `null` when the name has no trailing accession. */
function accessionOf(dataset: string): string | null {
  const m = /\(([^()]+)\)\s*$/.exec(dataset)
  return m ? m[1]!.trim() : null
}

/** "female" -> "Female". */
function capitalize(text: string): string {
  return text === '' ? text : text[0]!.toUpperCase() + text.slice(1)
}

/** Rounds a float32 extent to a readable number (38.29999923706055 -> 38.3). */
export function roundNice(value: number): number {
  return Number.isInteger(value) ? value : Number(value.toPrecision(6))
}

class SetBuilder {
  readonly values: string[]
  readonly labels = new Map<string, string>()
  readonly aliases = new Map<string, string[]>()
  private readonly known: Set<string>

  constructor(values: string[]) {
    this.values = values
    this.known = new Set(values)
    for (const v of values) this.labels.set(v, v === UNKNOWN ? 'Unknown' : capitalize(v))
    // Canonical values first, so an alias never shadows a real value.
    for (const v of values) this.aliases.set(normalizeKey(v), [v])
    if (this.known.has(UNKNOWN)) for (const a of UNKNOWN_ALIASES) this.alias(a, [UNKNOWN])
  }

  /** Adds an alias for the values that exist; first definition wins. */
  alias(name: string, targets: readonly string[]): void {
    const present = targets.filter((t) => this.known.has(t))
    const key = normalizeKey(name)
    if (present.length === 0 || key === '' || this.aliases.has(key)) return
    this.aliases.set(key, [...new Set(present)])
  }

  label(value: string, text: string): void {
    if (this.known.has(value)) this.labels.set(value, text)
  }

  build(): SetFieldVocabulary {
    return { values: this.values, labels: this.labels, aliases: this.aliases }
  }
}

function dictionary(column: ColumnInfo | undefined): string[] {
  return column?.kind === 'cat' ? [...(column.values ?? [])] : []
}

/**
 * Builds the vocabulary from the worker's columns (`DatasetInfo.columns`), `countries.json`,
 * `health.json` and, optionally, the study lookup (names otherwise come from the `dataset`
 * column dictionary).
 */
export function createVocabulary(
  columns: ColumnInfo[] | Record<string, ColumnInfo>,
  lookups: VocabularyLookups,
  studies: StudyLookup = {},
): Vocabulary {
  const byName: Record<string, ColumnInfo> = Array.isArray(columns)
    ? Object.fromEntries(columns.map((c) => [c.name, c]))
    : columns
  const col = (field: SetField | RangeField) => byName[INTENT_FIELDS[field].target]

  // Countries and continents.
  const countryCodes = dictionary(col('country'))
  const country = new SetBuilder(countryCodes)
  const continentCountries = new Map<string, string[]>()
  const present = new Set(countryCodes)
  for (const c of lookups.countries) {
    if (!present.has(c.iso3)) continue
    country.label(c.iso3, c.name)
    country.alias(c.name, [c.iso3])
    if (c.continent && c.continent !== UNKNOWN) {
      const list = continentCountries.get(c.continent) ?? []
      list.push(c.iso3)
      continentCountries.set(c.continent, list)
    }
  }
  for (const [iso3, names] of Object.entries(COUNTRY_ALIASES)) {
    for (const name of names) country.alias(name, [iso3])
  }
  const continentOrder = ['Africa', 'Asia', 'Europe', 'North America', 'South America', 'Oceania']
  const continents = [...continentCountries.keys()].sort((a, b) => {
    const ia = continentOrder.indexOf(a)
    const ib = continentOrder.indexOf(b)
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib) || a.localeCompare(b)
  })
  const continent = new SetBuilder(continents)
  for (const c of continents) continent.label(c, c)
  for (const [name, names] of Object.entries(CONTINENT_ALIASES)) {
    for (const alias of names) continent.alias(alias, [name])
  }

  // Health labels and groups.
  const healthValues = dictionary(col('health'))
  const health = new SetBuilder(healthValues)
  for (const [alias, labels] of Object.entries(HEALTH_ALIASES)) health.alias(alias, labels)
  const healthPresent = new Set(healthValues)
  const groupLabels = new Map<string, string[]>()
  for (const { label, group } of lookups.health.labels) {
    if (!healthPresent.has(label) || group === UNKNOWN) continue
    const list = groupLabels.get(group) ?? []
    list.push(label)
    groupLabels.set(group, list)
  }
  const groupIds = lookups.health.groups.map((g) => g.id).filter((id) => groupLabels.has(id))
  const healthGroup = new SetBuilder(groupIds)
  for (const g of lookups.health.groups) {
    healthGroup.label(g.id, g.label)
    healthGroup.alias(g.label, [g.id])
    healthGroup.alias(g.id.replaceAll('_', ' '), [g.id])
  }
  for (const [alias, id] of Object.entries(HEALTH_GROUP_ALIASES)) healthGroup.alias(alias, [id])

  // Sex and antibiotics.
  const sex = new SetBuilder(dictionary(col('sex')))
  for (const [alias, value] of Object.entries(SEX_ALIASES)) sex.alias(alias, [value])
  const antibiotics = new SetBuilder(dictionary(col('antibiotics')))
  for (const [alias, value] of Object.entries(ANTIBIOTICS_ALIASES))
    antibiotics.alias(alias, [value])

  // Studies: accession, full dataset name and the name without its accession.
  const studyValues = dictionary(col('study'))
  const study = new SetBuilder(studyValues)
  const names = new Map<string, string>()
  for (const name of dictionary(byName['dataset'])) {
    const accession = accessionOf(name)
    if (accession && !names.has(accession)) names.set(accession, name)
  }
  for (const [accession, info] of Object.entries(studies)) {
    if (info.dataset && !names.has(accession)) names.set(accession, info.dataset)
  }
  // Also the name without a trailing year ("QinJ_2012" -> "QinJ"), when only one study has it.
  const base = (name: string) =>
    name.replace(/\s*\([^()]*\)\s*$/, '').replace(/[_\s-]+(?:19|20)\d\d[a-z]?$/i, '')
  const baseCount = new Map<string, number>()
  for (const name of names.values()) baseCount.set(base(name), (baseCount.get(base(name)) ?? 0) + 1)
  for (const [accession, name] of names) {
    study.label(accession, name)
    study.alias(name, [accession])
    const short = name.replace(/\s*\([^()]*\)\s*$/, '')
    if (short !== name) study.alias(short, [accession])
    const b = base(name)
    if (b !== short && b.length >= 3 && baseCount.get(b) === 1) study.alias(b, [accession])
  }

  const range = (field: RangeField, unit: string): RangeFieldVocabulary => {
    const extent = col(field)?.extent
    const ok = extent && Number.isFinite(extent.min) && Number.isFinite(extent.max)
    return { extent: ok ? { min: extent.min, max: extent.max } : null, unit }
  }

  return {
    columns: byName,
    sets: {
      sex: sex.build(),
      country: country.build(),
      continent: continent.build(),
      health: health.build(),
      health_group: healthGroup.build(),
      antibiotics: antibiotics.build(),
      study: study.build(),
    },
    ranges: {
      age: range('age', 'years'),
      bmi: range('bmi', 'kg/m²'),
      depth: range('depth', 'reads'),
    },
    continentCountries,
    groupLabels,
  }
}

/** Canonical values for a value the model wrote, or `null` when it matches nothing. */
export function resolveValue(vocab: Vocabulary, field: SetField, raw: string): string[] | null {
  const set = vocab.sets[field]
  const key = normalizeKey(raw)
  return set.aliases.get(key) ?? set.aliases.get(key.replace(/^the /, '')) ?? null
}
