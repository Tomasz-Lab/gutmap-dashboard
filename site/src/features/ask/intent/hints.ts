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
  /** Add the "Named in the question" line (default true; the Ask worker sends it separately). */
  named?: boolean
}

/** One line naming the exact values `text` mentions (`namedValues`), or '' when none. */
export function namedLine(vocab: Vocabulary, text: string): string {
  const named = namedValues(vocab, text)
  return named.length
    ? `Named in the question (exact values to use): ${named
        .map((m) => `"${m.phrase}" -> ${m.field}: ${m.values.join(' | ')}`)
        .join('; ')}`
    : ''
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
      const short = name.replace(/\s*\([^()]*\)\s*$/, '')
      return keep(v, name, short, short.replace(/[_\s-]+(?:19|20)\d\d[a-z]?$/i, ''))
    })
    .map((v) => {
      const name = sets.study.labels.get(v)
      return name && name !== v ? `${v} ${name.replace(/\s*\([^()]*\)\s*$/, '')}` : v
    })
  if (studies.length) lines.push(`Studies: ${studies.join('; ')}`)

  if (!all && options.named !== false) {
    const line = namedLine(vocab, question ?? '')
    if (line) lines.push(line)
  }

  lines.push('Rules:')
  lines.push('- Ranges keep only known values unless the user asks to include unknown.')
  lines.push(
    '- "except X", "excluding X", "not from X" -> exclude (unknown stays); "not on antibiotics" -> antibiotics no.',
  )
  lines.push('- "obese"/"obesity" is the health label; use bmi only when BMI is mentioned.')
  if (sets.health.values.includes('control') && sets.health.values.includes('healthy'))
    lines.push(
      '- The word "healthy" -> health: healthy and control (both). Without it, add no health filter for "people", "adults" or "samples".',
    )
  lines.push(
    '- "over/above/older than N" -> min N; "under/below/younger than N" -> max N; "including unknown" -> includeUnknown true; "with a known X" -> range of X with no bounds.',
  )
  lines.push('- Follow-ups change the current filters; "start over"/"reset" -> reset.')
  return lines.join('\n')
}

/** Set fields tried for each phrase, in order (the first that knows the phrase wins). */
const NAMED_FIELDS: readonly SetField[] = [
  'health',
  'health_group',
  'country',
  'continent',
  'sex',
  'study',
]
/** Words that resolve to something but mean nothing on their own in a question. */
const NOISE = new Set(
  'a an the and or of in on at to from for with only also just now same but not no yes all any samples sample people patients cohort cohorts study studies show me what do we have who are is unknown na none'.split(
    ' ',
  ),
)

export interface NamedValue {
  phrase: string
  field: SetField
  values: string[]
}

/**
 * Dictionary values the text names, by deterministic matching of its word n-grams (longest
 * first) against names and aliases, with a plural `s` dropped ("diabetics" -> "diabetic").
 * Sent to the model as exact values, so it copies them instead of guessing (e.g. IBD -> three
 * labels, "COVID-19").
 */
export function namedValues(vocab: Vocabulary, text: string): NamedValue[] {
  const words = normalizeKey(text)
    .replaceAll(/[^\p{L}\p{N}'+_-]+/gu, ' ')
    .split(' ')
    .filter(Boolean)
  const out: NamedValue[] = []
  const seen = new Set<string>()
  let i = 0
  while (i < words.length) {
    let matched = 0
    for (let n = Math.min(5, words.length - i); n >= 1 && !matched; n--) {
      const phrase = words.slice(i, i + n).join(' ')
      if (n === 1 && (NOISE.has(phrase) || phrase.length < 2)) continue
      // "us" is a country only after "the", "from" or "in" ("show us women" names no country).
      if (phrase === 'us' && !['the', 'from', 'in'].includes(words[i - 1] ?? '')) continue
      for (const candidate of phrase.endsWith('s') ? [phrase, phrase.slice(0, -1)] : [phrase]) {
        const field = NAMED_FIELDS.find((f) => vocab.sets[f].aliases.has(candidate))
        if (!field) continue
        let values = vocab.sets[field].aliases.get(candidate)!
        // "healthy" people are the healthy and the control labels (same rule as the prompt).
        if (field === 'health' && values.length === 1 && values[0] === 'healthy')
          values = vocab.sets.health.values.includes('control') ? ['healthy', 'control'] : values
        const key = `${field}:${values.join('|')}`
        if (!seen.has(key)) {
          seen.add(key)
          out.push({ phrase, field, values })
        }
        matched = n
        break
      }
    }
    i += Math.max(matched, 1)
  }
  return out
}
