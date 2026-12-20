// Applying validated intents to the filter state as a diff (issue #114).
import type { FieldFilter, FilterState } from '../../../engine'
import { sanitizeFilters } from '../../../state/urlFilters'
import {
  INTENT_FIELDS,
  type IntentField,
  type Op,
  type RangeField,
  type RangeOp,
  type SetField,
  type SetOp,
} from './types'
import type { Vocabulary } from './vocabulary'

/** Filter values of a set op: continents and health groups expanded to their members. */
export function expandValues(vocab: Vocabulary, field: SetField, values: string[]): string[] {
  const out: string[] = []
  const push = (v: string) => {
    if (!out.includes(v)) out.push(v)
  }
  for (const v of values) {
    if (field === 'continent') (vocab.continentCountries.get(v) ?? []).forEach(push)
    else if (field === 'health_group') (vocab.groupLabels.get(v) ?? []).forEach(push)
    else push(v)
  }
  return out
}

/** All values of the filter field behind `field` (the column dictionary). */
function dictionaryOf(vocab: Vocabulary, field: SetField): string[] {
  return vocab.columns[INTENT_FIELDS[field].target]?.values ?? []
}

function currentValues(state: FilterState, target: string): string[] | null {
  const filter = state[target]
  return filter?.kind === 'set' && filter.values.length > 0 ? filter.values : null
}

function applySetOp(vocab: Vocabulary, state: FilterState, op: SetOp): FilterState {
  const target = INTENT_FIELDS[op.field].target
  const values = expandValues(vocab, op.field, op.values)
  const current = currentValues(state, target)
  const complement = () => dictionaryOf(vocab, op.field).filter((v) => !values.includes(v))
  let next: string[]
  switch (op.op) {
    case 'set':
      next = values
      break
    case 'add':
      next = current ? [...current, ...values.filter((v) => !current.includes(v))] : values
      break
    case 'remove':
      // Removing from "everything" (no filter) keeps everything else.
      next = current ? current.filter((v) => !values.includes(v)) : complement()
      break
    case 'exclude':
      next = complement()
      break
  }
  const out = { ...state }
  // An empty selection means "no filter", like unticking the last box in the sidebar.
  if (next.length === 0) delete out[target]
  else out[target] = { kind: 'set', values: next }
  return out
}

/**
 * The filter state after the operations, applied in order on top of `state` (diff semantics:
 * fields the operations do not touch keep their filters). The result is passed through
 * `sanitizeFilters`, so it only holds fields and values that exist in the data.
 */
export function applyOps(state: FilterState, ops: readonly Op[], vocab: Vocabulary): FilterState {
  let next: FilterState = { ...state }
  for (const op of ops) {
    if (op.op === 'reset') {
      next = {}
    } else if (op.op === 'clear') {
      next = { ...next }
      delete next[INTENT_FIELDS[op.field].target]
    } else if (op.op === 'range') {
      const target = INTENT_FIELDS[op.field].target
      const includeUnknown = op.includeUnknown ?? false
      next = { ...next }
      if (op.min === undefined && op.max === undefined && includeUnknown) {
        delete next[target]
      } else {
        const filter: FieldFilter = { kind: 'range', includeUnknown }
        if (op.min !== undefined) filter.min = op.min
        if (op.max !== undefined) filter.max = op.max
        next[target] = filter
      }
    } else {
      next = applySetOp(vocab, next, op)
    }
  }
  return sanitizeFilters(next, vocab.columns)
}

/** Intent field that writes a filter field (the direct one, never a shorthand). */
const FIELD_OF_TARGET = new Map<string, IntentField>(
  (Object.keys(INTENT_FIELDS) as IntentField[])
    .filter((f) => f !== 'continent' && f !== 'health_group')
    .map((f) => [INTENT_FIELDS[f].target, f]),
)

/**
 * A filter state as operations (`reset`, then one `set` / `range` per field), e.g. to show the
 * model the current selection or to replay a state. Fields outside the intent language are
 * left out.
 */
export function stateToOps(state: FilterState): Op[] {
  const ops: Op[] = [{ op: 'reset' }]
  for (const [target, filter] of Object.entries(state)) {
    const field = FIELD_OF_TARGET.get(target)
    if (!field) continue
    if (filter.kind === 'set' && INTENT_FIELDS[field].kind === 'set') {
      if (filter.values.length > 0)
        ops.push({ op: 'set', field: field as SetField, values: [...filter.values] })
    } else if (filter.kind === 'range' && INTENT_FIELDS[field].kind === 'range') {
      const op: RangeOp = { op: 'range', field: field as RangeField }
      if (filter.min !== undefined) op.min = filter.min
      if (filter.max !== undefined) op.max = filter.max
      if (filter.includeUnknown) op.includeUnknown = true
      if (op.min !== undefined || op.max !== undefined || !filter.includeUnknown) ops.push(op)
    }
  }
  return ops
}
