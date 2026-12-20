// Validator and sanitiser of model output (issue #114). Anything the model produces goes
// through `validateIntent` before it can touch the filters: unknown fields and values are
// rejected with a reason, values are mapped to the canonical dictionary values, numbers are
// parsed and clamped to the data, duplicates are removed.
import { normalizeKey, resolveValue, type Vocabulary } from './vocabulary'
import {
  INTENT_FIELDS,
  SET_OPS,
  type IntentField,
  type Op,
  type RangeField,
  type RangeOp,
  type SetField,
  type SetOpName,
} from './types'

/** At most this many operations are taken from one answer; the rest is reported as an error. */
export const MAX_OPS = 16
/** Longest reply kept (characters). */
export const MAX_REPLY = 300

export interface ValidationResult {
  /** True when the output was valid as a whole (no errors). */
  ok: boolean
  /** The valid operations, canonical and deduplicated, in order. Safe to apply. */
  ops: Op[]
  /** The model's reply text, trimmed (may be empty). */
  reply: string
  /** Why parts of the output were rejected or changed. */
  errors: string[]
}

/** Field names the model may write instead of the intent names. */
const FIELD_ALIASES: Record<string, IntentField> = {
  age_years: 'age',
  country_iso3: 'country',
  countries: 'country',
  continents: 'continent',
  health_label: 'health',
  health_state: 'health',
  health_status: 'health',
  disease: 'health',
  condition: 'health',
  group: 'health_group',
  abx: 'antibiotics',
  antibiotic: 'antibiotics',
  study_accession: 'study',
  studies: 'study',
  bioproject: 'study',
  read_count: 'depth',
  reads: 'depth',
  sequencing_depth: 'depth',
  gender: 'sex',
}

function fieldOf(raw: unknown): IntentField | null {
  if (typeof raw !== 'string') return null
  const key = normalizeKey(raw).replaceAll(/[\s-]+/g, '_')
  if (Object.hasOwn(INTENT_FIELDS, key)) return key as IntentField
  return Object.hasOwn(FIELD_ALIASES, key) ? FIELD_ALIASES[key]! : null
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

const SUFFIX: Record<string, number> = { k: 1e3, m: 1e6, g: 1e9, b: 1e9 }

/** A finite number from a number or numeric text (`"10M"`, `"1e7"`, `"2,000"`). */
export function parseNumber(raw: unknown): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null
  if (typeof raw !== 'string') return null
  const m = /^\s*(-?[\d,]*\.?\d+(?:e[+-]?\d+)?)\s*([kmgb])?\s*$/i.exec(raw)
  if (!m) return null
  const n = Number(m[1]!.replaceAll(',', '')) * (m[2] ? SUFFIX[m[2].toLowerCase()]! : 1)
  return Number.isFinite(n) ? n : null
}

function parseJson(raw: unknown, errors: string[]): unknown {
  if (typeof raw !== 'string') return raw
  const text = raw.trim()
  // Models sometimes wrap JSON in a Markdown fence.
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/.exec(text)
  try {
    return JSON.parse(fenced ? fenced[1]! : text) as unknown
  } catch {
    errors.push('output is not valid JSON')
    return undefined
  }
}

function setOp(
  vocab: Vocabulary,
  op: SetOpName,
  field: SetField,
  rawValues: unknown,
  errors: string[],
): Op | null {
  const list = Array.isArray(rawValues) ? rawValues : rawValues === undefined ? [] : [rawValues]
  const values: string[] = []
  for (const raw of list) {
    const resolved =
      typeof raw === 'string' || typeof raw === 'number'
        ? resolveValue(vocab, field, String(raw))
        : null
    if (!resolved) {
      errors.push(`${field}: unknown value ${JSON.stringify(raw)}`)
      continue
    }
    for (const v of resolved) if (!values.includes(v)) values.push(v)
  }
  if (values.length === 0) {
    errors.push(`${op} ${field}: no valid values, operation dropped`)
    return null
  }
  return { op, field, values }
}

function rangeOp(
  vocab: Vocabulary,
  field: RangeField,
  item: Record<string, unknown>,
  errors: string[],
): Op | null {
  const bound = (name: 'min' | 'max'): number | undefined | null => {
    const raw = item[name]
    if (raw === undefined || raw === null || raw === '') return undefined
    const n = parseNumber(raw)
    if (n === null) errors.push(`${field}: ${name} is not a number (${JSON.stringify(raw)})`)
    return n
  }
  let min = bound('min')
  let max = bound('max')
  if (min === null || max === null) return null
  if (min !== undefined && max !== undefined && min > max) {
    errors.push(`${field}: min > max, bounds swapped`)
    ;[min, max] = [max, min]
  }
  const extent = vocab.ranges[field].extent
  if (extent) {
    if ((min !== undefined && min > extent.max) || (max !== undefined && max < extent.min)) {
      errors.push(
        `${field}: range outside the data (${extent.min}–${extent.max}), operation dropped`,
      )
      return null
    }
    // A bound at or beyond the end of the data selects the same rows as an open bound
    // ("0–17" and "≤ 17" are the same filter), so it is dropped: one canonical form.
    if (min !== undefined && min <= extent.min) min = undefined
    if (max !== undefined && max >= extent.max) max = undefined
  }
  const unknown = item['includeUnknown'] ?? item['include_unknown']
  if (unknown !== undefined && typeof unknown !== 'boolean') {
    errors.push(`${field}: includeUnknown must be true or false`)
  }
  const op: RangeOp = { op: 'range', field }
  if (min !== undefined) op.min = min
  if (max !== undefined) op.max = max
  if (unknown === true) op.includeUnknown = true
  return op
}

function validateOp(vocab: Vocabulary, item: unknown, errors: string[]): Op | null {
  if (!isRecord(item)) {
    errors.push('operation is not an object')
    return null
  }
  const name = typeof item['op'] === 'string' ? normalizeKey(item['op']) : ''
  if (name === 'reset') return { op: 'reset' }
  const field = fieldOf(item['field'])
  if (!field) {
    errors.push(`unknown field ${JSON.stringify(item['field'])}`)
    return null
  }
  const kind = INTENT_FIELDS[field].kind
  if (name === 'clear') return { op: 'clear', field }
  if ((SET_OPS as readonly string[]).includes(name)) {
    if (kind !== 'set') {
      errors.push(`${name} does not apply to the range field ${field}`)
      return null
    }
    return setOp(vocab, name as SetOpName, field as SetField, item['values'], errors)
  }
  if (name === 'range') {
    if (kind !== 'range') {
      errors.push(`range does not apply to the set field ${field}`)
      return null
    }
    return rangeOp(vocab, field as RangeField, item, errors)
  }
  errors.push(`unknown operation ${JSON.stringify(item['op'])}`)
  return null
}

/**
 * Checks raw model output (a JSON string or an already parsed value) against the vocabulary.
 * Accepts `{ ops, reply }` or a bare array of operations. Invalid parts are dropped and
 * reported; only canonical, valid operations are returned.
 */
export function validateIntent(raw: unknown, vocab: Vocabulary): ValidationResult {
  const errors: string[] = []
  const parsed = parseJson(raw, errors)
  if (parsed === undefined) return { ok: false, ops: [], reply: '', errors }
  const body = Array.isArray(parsed) ? { ops: parsed } : parsed
  if (!isRecord(body)) {
    return { ok: false, ops: [], reply: '', errors: ['output is not an object'] }
  }
  let reply = ''
  if (typeof body['reply'] === 'string') reply = body['reply'].trim().slice(0, MAX_REPLY)
  else if (body['reply'] !== undefined) errors.push('reply is not a string')

  const rawOps = body['ops']
  if (!Array.isArray(rawOps)) {
    if (rawOps !== undefined) errors.push('ops is not a list')
    return { ok: errors.length === 0 && rawOps === undefined, ops: [], reply, errors }
  }
  if (rawOps.length > MAX_OPS) errors.push(`more than ${MAX_OPS} operations, the rest dropped`)
  const ops: Op[] = []
  let previous = ''
  for (const item of rawOps.slice(0, MAX_OPS)) {
    const op = validateOp(vocab, item, errors)
    if (!op) continue
    // A repeated operation is a no-op only right after itself (order matters otherwise).
    const key = JSON.stringify(op)
    if (key === previous) continue
    previous = key
    ops.push(op)
  }
  return { ok: errors.length === 0, ops, reply, errors }
}
