// Conversation state of the Ask panel (issues #116, #117): pure functions, no React. Each turn
// keeps what the model said, what was applied and the filters before and after, so Undo can
// restore them and follow-ups see the conversation. See docs/architecture.md ("Ask panel").
import type { FieldFilter, FilterState } from '../../engine'
import {
  INTENT_FIELDS,
  applyOps,
  describeOps,
  namedLine,
  stateToOps,
  validateIntent,
  vocabularyHints,
  type IntentField,
  type JsonSchema,
  type Op,
  type Vocabulary,
} from './intent'
import type { AskRequest } from './model'

/** Example questions shown as chips (they work on the synthetic data and the fake model). */
export const ASK_EXAMPLES = [
  'Women from Germany over 60',
  "Crohn's disease or ulcerative colitis",
  'Healthy adults in Asia',
  'Not on antibiotics',
] as const

/** The confirmation when an answer changes nothing (e.g. "how many samples are there?"). */
export const NO_CHANGES =
  'No filter changes. Try naming a country, health state, age, sex, BMI, antibiotics, study or sequencing depth.'

/** Earlier turns the model sees with each question. */
export const ASK_HISTORY_TURNS = 6

export interface Turn {
  id: number
  question: string
  /** The model's raw output. */
  output: string
  /** The validated operations that were applied. */
  opsApplied: Op[]
  /** What could not be used, in words for the user. */
  notUnderstood: string[]
  /** `describeOps(opsApplied)`: the confirmation shown and announced. */
  confirmation: string
  stateBefore: FilterState
  stateAfter: FilterState
}

export interface ConversationState {
  turns: Turn[]
  /** The question the model is answering now. */
  pending: { id: number; question: string } | null
  /** The last question failed (model error); offers Try again. */
  failure: { question: string; message: string } | null
  nextId: number
}

export const initialConversation: ConversationState = {
  turns: [],
  pending: null,
  failure: null,
  nextId: 1,
}

export type ConversationAction =
  | { type: 'asked'; question: string }
  | { type: 'answered'; id: number; turn: Omit<Turn, 'id' | 'question'> }
  | { type: 'failed'; id: number; message: string }
  | { type: 'cancelled'; id: number }
  | { type: 'undo'; id: number }
  | { type: 'startOver' }

export function conversationReducer(
  state: ConversationState,
  action: ConversationAction,
): ConversationState {
  switch (action.type) {
    case 'asked':
      if (state.pending) return state
      return {
        ...state,
        pending: { id: state.nextId, question: action.question },
        failure: null,
        nextId: state.nextId + 1,
      }
    case 'answered': {
      const pending = state.pending
      if (pending?.id !== action.id) return state
      const turn: Turn = { id: pending.id, question: pending.question, ...action.turn }
      return { ...state, turns: [...state.turns, turn], pending: null }
    }
    case 'failed':
      if (state.pending?.id !== action.id) return state
      return {
        ...state,
        pending: null,
        failure: { question: state.pending.question, message: action.message },
      }
    case 'cancelled':
      return state.pending?.id === action.id ? { ...state, pending: null } : state
    case 'undo': {
      // Undo of a turn also drops the turns after it: their filters are gone too.
      const index = state.turns.findIndex((t) => t.id === action.id)
      if (index === -1) return state
      return { ...state, turns: state.turns.slice(0, index), failure: null }
    }
    case 'startOver':
      return { ...initialConversation, nextId: state.nextId }
  }
}

/** The request for `question`, with the last turns and the filters as they are now. */
export function buildRequest(
  question: string,
  turns: readonly Pick<Turn, 'question' | 'output' | 'confirmation'>[],
  filters: FilterState,
  vocab: Vocabulary,
  schema: JsonSchema,
): AskRequest {
  const history = turns.slice(-ASK_HISTORY_TURNS).map((t) => ({
    question: t.question,
    output: t.output,
    confirmation: t.confirmation,
  }))
  const context = [question, ...history.map((h) => h.question)].join(' ')
  return {
    question,
    history,
    currentOps: stateToOps(filters),
    hints: vocabularyHints(vocab, context, { named: false }),
    // From this question only: names from earlier turns ("women" then "now only men") confuse.
    named: namedLine(vocab, question),
    schema,
  }
}

function fieldName(field: string): string {
  return Object.hasOwn(INTENT_FIELDS, field)
    ? INTENT_FIELDS[field as IntentField].label.toLowerCase()
    : field
}

/** `validateIntent` errors as short sentences for users (duplicates and noise dropped). */
export function explainErrors(errors: readonly string[]): string[] {
  const out: string[] = []
  const push = (text: string) => {
    if (!out.includes(text)) out.push(text)
  }
  for (const error of errors) {
    let m: RegExpExecArray | null
    if ((m = /^(\w+): unknown value (.+)$/.exec(error))) {
      let value = m[2]!
      try {
        value = String(JSON.parse(value))
      } catch {
        // keep the raw text
      }
      push(`“${value}” is not a ${fieldName(m[1]!)} in the data.`)
    } else if (/: no valid values, operation dropped$/.test(error)) {
      // Already explained by the unknown values.
    } else if ((m = /^(\w+): range outside the data \((.+)\)/.exec(error))) {
      push(`The ${fieldName(m[1]!)} range is outside the data (${m[2]!}).`)
    } else if ((m = /^unknown field (.+)$/.exec(error))) {
      push(`There is no filter called ${m[1]!}.`)
    } else if (/not valid JSON|not an object|not a list/.test(error)) {
      push('The model’s answer could not be read.')
    } else if (/bounds swapped$/.test(error)) {
      // Harmless: the range was fixed.
    } else {
      push('Part of the answer could not be used.')
    }
  }
  return out
}

/** Validates the raw output and applies its valid operations to `filters`. */
export function resolveAnswer(
  output: string,
  filters: FilterState,
  vocab: Vocabulary,
): Omit<Turn, 'id' | 'question'> {
  const result = validateIntent(output, vocab)
  const stateAfter = applyOps(filters, result.ops, vocab)
  return {
    output,
    opsApplied: result.ops,
    notUnderstood: explainErrors(result.errors),
    confirmation: result.ops.length > 0 ? describeOps(result.ops, vocab) : NO_CHANGES,
    stateBefore: filters,
    stateAfter,
  }
}

const sameFilter = (a: FieldFilter | undefined, b: FieldFilter | undefined) =>
  JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

/**
 * Moves the dashboard from `current` to `target` with one `setFieldFilter` per changed field
 * (React batches them into one evaluation), so the URL, chips and counts update as they do
 * for the sidebar.
 */
export function applyFilterState(
  current: FilterState,
  target: FilterState,
  setFieldFilter: (field: string, filter: FieldFilter | null) => void,
): void {
  for (const field of new Set([...Object.keys(current), ...Object.keys(target)])) {
    if (!sameFilter(current[field], target[field])) setFieldFilter(field, target[field] ?? null)
  }
}

/** The text read out after an answer: the confirmation and what was not understood. */
export function announcement(turn: Pick<Turn, 'confirmation' | 'notUnderstood'>): string {
  return turn.notUnderstood.length
    ? `${turn.confirmation} Not understood: ${turn.notUnderstood.join(' ')}`
    : turn.confirmation
}
