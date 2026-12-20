// The one-sentence confirmation of what an answer changed (issue #114). Built from the
// validated operations, not from the model's words, so it is always true.
import { formatRangeValue } from '../../../components/filters/scale'
import { INTENT_FIELDS, type Op, type RangeOp, type SetField } from './types'
import type { Vocabulary } from './vocabulary'

function list(items: string[], joiner: 'or' | 'and', truncate = true): string {
  if (items.length <= 1) return items.join('')
  if (truncate && items.length > 6)
    return `${items.slice(0, 5).join(', ')} ${joiner} ${items.length - 5} more`
  return `${items.slice(0, -1).join(', ')} ${joiner} ${items.at(-1)!}`
}

function names(vocab: Vocabulary, field: SetField, values: string[]): string[] {
  return values.map((v) => vocab.sets[field].labels.get(v) ?? v)
}

function rangeText(op: RangeOp): string {
  const fmt = (n: number) => formatRangeValue(n, op.field === 'depth' ? 'log' : 'linear')
  const { min, max } = op
  let text: string
  if (min !== undefined && max !== undefined) text = `${fmt(min)}–${fmt(max)}`
  else if (min !== undefined) text = `≥ ${fmt(min)}`
  else if (max !== undefined) text = `≤ ${fmt(max)}`
  else return op.includeUnknown ? 'any value' : 'known values only'
  return `${text} (${op.includeUnknown ? 'unknown included' : 'unknown excluded'})`
}

function describeOp(vocab: Vocabulary, op: Op): string {
  if (op.op === 'reset') return 'cleared all filters'
  const label = INTENT_FIELDS[op.field].label
  if (op.op === 'clear') return `cleared ${label}`
  if (op.op === 'range') return `set ${label} to ${rangeText(op)}`
  const values = names(vocab, op.field, op.values)
  switch (op.op) {
    case 'set':
      return `set ${label} to ${list(values, 'or')}`
    case 'add':
      return `added ${list(values, 'and')} to ${label}`
    case 'remove':
      return `removed ${list(values, 'and')} from ${label}`
    case 'exclude':
      return `set ${label} to all except ${list(values, 'and')}`
  }
}

/**
 * One sentence that says what the operations do, e.g. "Cleared all filters, set Country to
 * Germany or France and set Age to ≥ 60 (unknown excluded)." Deterministic.
 */
export function describeOps(ops: readonly Op[], vocab: Vocabulary): string {
  if (ops.length === 0) return 'No filter changes.'
  const parts = ops.map((op) => describeOp(vocab, op))
  const sentence = list(parts, 'and', false)
  return `${sentence[0]!.toUpperCase()}${sentence.slice(1)}.`
}
