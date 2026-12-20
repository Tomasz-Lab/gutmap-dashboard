// Vocabulary hints for the Ask prompt (issue #114): the fields, their values and the synonyms
// a user may type, as compact text. With a question, only the entries it mentions are kept so
// that the prompt stays short for small models.
import { UNKNOWN } from '../../../engine'
import { AGE_WORDS, HEALTH_ALIASES, HEALTH_GROUP_ALIASES } from './aliases'
import { normalizeKey, roundNice, type Vocabulary } from './vocabulary'
import type { SetField } from './types'

/** Lower-cased words and phrases of a question, for matching names and aliases. */
function mentions(question: string): (name: string) => boolean {
  const text = ` ${normalizeKey(question).replaceAll(/[^\p{L}\p{N}'.+-]+/gu, ' ')} `
  return (name) => {
    const key = normalizeKey(name)
    if (key.length < 2) return false
    return text.includes(` ${key} `) || text.includes(` ${key}s `)
  }
}

/** Aliases of each canonical value (excluding the value itself), from the vocabulary. */
function aliasesByValue(vocab: Vocabulary, field: SetField): Map<string, string[]> {
  const out = new Map<string, string[]>()
  for (const [alias, values] of vocab.sets[field].aliases) {
    if (values.length !== 1) continue
    const value = values[0]!
    if (normalizeKey(value) === alias) continue
    const list = out.get(value) ?? []
    list.push(alias)
    out.set(value, list)
  }
  return out
}

function fmt(n: number): string {
  return String(roundNice(n))
}

function rangeLine(vocab: Vocabulary, field: 'age' | 'bmi' | 'depth'): string {
  const { extent, unit } = vocab.ranges[field]
  const span = extent ? `${fmt(extent.min)}–${fmt(extent.max)}` : 'no data'
  return `${field}: number in ${unit}, data ${span}`
}

export interface HintOptions {
  /** Keep every entry even when a question is given (default false). */
  full?: boolean
}

/**
 * Compact text describing the filter fields, allowed values and synonyms. Without a question
 * (or with `full`), every entry is listed; with a question, the value lists are filtered to
 * the entries whose code, name or alias appears in it, and sections without a match are left
 * out. The field list and the rules are always included.
 */
export function vocabularyHints(
  vocab: Vocabulary,
  question?: string,
  options: HintOptions = {},
): string {
  const all = question === undefined || options.full === true
  const said = mentions(question ?? '')
  const keep = (...names: string[]) => all || names.some(said)
  const lines: string[] = []
  const { sets } = vocab

  lines.push('Fields:')
  lines.push(`- sex: ${sets.sex.values.join(' | ')}`)
  lines.push(`- antibiotics: ${sets.antibiotics.values.join(' | ')} (antibiotic use)`)
  lines.push('- country: ISO3 code; continent: continent name (expands to its countries)')
  lines.push('- health: health label; health_group: group id (expands to its labels)')
  lines.push('- study: study accession')
  lines.push(`- ${rangeLine(vocab, 'age')}`)
  lines.push(`- ${rangeLine(vocab, 'bmi')}`)
  lines.push(`- ${rangeLine(vocab, 'depth')}; 10M reads = 10000000, 1k = 1000`)

  const countryAliases = aliasesByValue(vocab, 'country')
  const countries = sets.country.values
    .filter((v) => v !== UNKNOWN)
    .filter((v) => keep(v, sets.country.labels.get(v) ?? v, ...(countryAliases.get(v) ?? [])))
    .map((v) => {
      const name = sets.country.labels.get(v) ?? v
      const extra = (countryAliases.get(v) ?? []).filter((a) => a !== normalizeKey(name))
      return `${v} ${name}${extra.length ? ` (${extra.join(', ')})` : ''}`
    })
  if (countries.length) lines.push(`Countries: ${countries.join('; ')}`)

  const continents = sets.continent.values
    .filter((c) => keep(c, ...(aliasesByValue(vocab, 'continent').get(c) ?? [])))
    .map((c) => `${c} = ${(vocab.continentCountries.get(c) ?? []).join(', ')}`)
  if (continents.length) lines.push(`Continents: ${continents.join('; ')}`)

  const groupAliases = new Map<string, string[]>()
  for (const [alias, id] of Object.entries(HEALTH_GROUP_ALIASES)) {
    groupAliases.set(id, [...(groupAliases.get(id) ?? []), alias])
  }
  const groups = sets.health_group.values
    .filter((g) => {
      const labels = vocab.groupLabels.get(g) ?? []
      return keep(
        g,
        sets.health_group.labels.get(g) ?? g,
        ...labels,
        ...(groupAliases.get(g) ?? []),
      )
    })
    .map((g) => {
      const words = groupAliases.get(g)
      const label = sets.health_group.labels.get(g) ?? g
      const labels = (vocab.groupLabels.get(g) ?? []).join(', ')
      return `${g} (${label}${words ? `; ${words.join(', ')}` : ''}): ${labels}`
    })
  if (groups.length) lines.push(`Health groups and their labels: ${groups.join(' | ')}`)

  // Only what `resolveValue` really does: the resolved aliases, not the raw table.
  const healthWords = Object.keys(HEALTH_ALIASES)
    .map((alias) => [alias, sets.health.aliases.get(normalizeKey(alias))] as const)
    .filter(
      (entry): entry is readonly [string, string[]] =>
        entry[1] !== undefined &&
        !(entry[1].length === 1 && normalizeKey(entry[1][0]!) === normalizeKey(entry[0])) &&
        keep(entry[0]),
    )
    .map(([alias, labels]) => `${alias} = ${labels.join(' + ')}`)
  if (healthWords.length) lines.push(`Health synonyms: ${healthWords.join('; ')}`)

  const ageWords = AGE_WORDS.filter((w) => keep(...w.words)).map((w) => {
    const span =
      w.min !== undefined && w.max !== undefined
        ? `${w.min}–${w.max}`
        : w.min !== undefined
          ? `min ${w.min}`
          : `max ${w.max}`
    return `${w.words.slice(0, 2).join('/')} = age ${span}`
  })
  if (ageWords.length) lines.push(`Age words: ${ageWords.join('; ')}`)

  const studies = sets.study.values
    .filter((v) => v !== UNKNOWN)
    .filter((v) => {
      const name = sets.study.labels.get(v) ?? v
      return keep(v, name, name.replace(/\s*\([^()]*\)\s*$/, ''))
    })
    .map((v) => {
      const name = sets.study.labels.get(v)
      return name && name !== v ? `${v} ${name.replace(/\s*\([^()]*\)\s*$/, '')}` : v
    })
  if (studies.length) lines.push(`Studies: ${studies.join('; ')}`)

  lines.push('Rules:')
  lines.push('- Ranges keep only known values unless the user asks to include unknown.')
  lines.push(
    '- "except X", "excluding X", "not from X" -> exclude (unknown stays); "not on antibiotics" -> antibiotics no.',
  )
  lines.push('- "obese"/"obesity" is the health label; use bmi only when BMI is mentioned.')
  if (sets.health.values.includes('control') && sets.health.values.includes('healthy'))
    lines.push('- "healthy" people -> health: healthy and control (both).')
  lines.push('- Follow-ups change the current filters; "start over"/"reset" -> reset.')
  return lines.join('\n')
}
