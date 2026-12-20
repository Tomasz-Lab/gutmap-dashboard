import { describe, expect, it, vi } from 'vitest'
import type { FilterState } from '../../engine'
import {
  ASK_HISTORY_TURNS,
  NO_CHANGES,
  announcement,
  applyFilterState,
  buildRequest,
  conversationReducer,
  explainErrors,
  initialConversation,
  resolveAnswer,
  type ConversationState,
  type Turn,
} from './conversation'
import { buildIntentSchema } from './intent'
import { syntheticVocabulary } from './intent/__fixtures__/synthetic'

const vocab = syntheticVocabulary()
const schema = buildIntentSchema(vocab)
const DEU: FilterState = { country_iso3: { kind: 'set', values: ['DEU'] } }

function answer(state: ConversationState, output: string, filters: FilterState) {
  const id = state.pending!.id
  return conversationReducer(state, {
    type: 'answered',
    id,
    turn: resolveAnswer(output, filters, vocab),
  })
}

describe('conversationReducer', () => {
  it('asks, answers and keeps turns in order with their states', () => {
    let s = conversationReducer(initialConversation, { type: 'asked', question: 'Germany' })
    expect(s.pending).toEqual({ id: 1, question: 'Germany' })
    // A second question while one is pending is ignored.
    expect(conversationReducer(s, { type: 'asked', question: 'x' })).toBe(s)
    s = answer(s, '{"ops":[{"op":"set","field":"country","values":["Germany"]}]}', {})
    expect(s.pending).toBeNull()
    expect(s.turns).toHaveLength(1)
    expect(s.turns[0]).toMatchObject({
      id: 1,
      question: 'Germany',
      stateBefore: {},
      stateAfter: DEU,
      confirmation: 'Set Country to Germany.',
    })
  })

  it('ignores answers to a question that is no longer pending', () => {
    const s = conversationReducer(initialConversation, { type: 'asked', question: 'q' })
    const cancelled = conversationReducer(s, { type: 'cancelled', id: 1 })
    expect(cancelled.pending).toBeNull()
    const late = conversationReducer(cancelled, {
      type: 'answered',
      id: 1,
      turn: resolveAnswer('{"ops":[]}', {}, vocab),
    })
    expect(late).toBe(cancelled)
  })

  it('records a failure and clears it on the next question', () => {
    let s = conversationReducer(initialConversation, { type: 'asked', question: 'q' })
    s = conversationReducer(s, { type: 'failed', id: 1, message: 'boom' })
    expect(s.failure).toEqual({ question: 'q', message: 'boom' })
    s = conversationReducer(s, { type: 'asked', question: 'q' })
    expect(s.failure).toBeNull()
    expect(s.pending?.id).toBe(2)
  })

  it('undo drops the turn and every later one; start over empties everything', () => {
    let s: ConversationState = initialConversation
    let filters: FilterState = {}
    for (const q of ['women', 'from Germany', 'older than 60']) {
      s = conversationReducer(s, { type: 'asked', question: q })
      const ops =
        q === 'women'
          ? '[{"op":"set","field":"sex","values":["female"]}]'
          : q === 'from Germany'
            ? '[{"op":"set","field":"country","values":["DEU"]}]'
            : '[{"op":"range","field":"age","min":60}]'
      s = answer(s, ops, filters)
      filters = s.turns.at(-1)!.stateAfter
    }
    expect(s.turns.map((t) => t.id)).toEqual([1, 2, 3])
    const undone = conversationReducer(s, { type: 'undo', id: 2 })
    expect(undone.turns.map((t) => t.id)).toEqual([1])
    // The state to restore is the undone turn's `stateBefore`.
    expect(s.turns[1]!.stateBefore).toEqual({ sex: { kind: 'set', values: ['female'] } })
    expect(conversationReducer(s, { type: 'undo', id: 99 })).toBe(s)

    const fresh = conversationReducer(s, { type: 'startOver' })
    expect(fresh.turns).toEqual([])
    expect(fresh.pending).toBeNull()
    expect(fresh.nextId).toBe(s.nextId)
  })
})

describe('resolveAnswer', () => {
  it('applies the valid operations and explains the rest', () => {
    const turn = resolveAnswer(
      JSON.stringify({
        ops: [
          { op: 'set', field: 'country', values: ['Atlantis'] },
          { op: 'set', field: 'sex', values: ['women'] },
        ],
        reply: 'I made something up.',
      }),
      DEU,
      vocab,
    )
    expect(turn.stateAfter).toEqual({ ...DEU, sex: { kind: 'set', values: ['female'] } })
    expect(turn.confirmation).toBe('Set Sex to Female.')
    expect(turn.notUnderstood).toEqual(['“Atlantis” is not a country in the data.'])
    expect(announcement(turn)).toBe(
      'Set Sex to Female. Not understood: “Atlantis” is not a country in the data.',
    )
  })

  it('says that a model-set range leaves out unknown values', () => {
    const turn = resolveAnswer('{"ops":[{"op":"range","field":"age","min":60}]}', {}, vocab)
    expect(turn.stateAfter).toEqual({
      age_years: { kind: 'range', min: 60, includeUnknown: false },
    })
    expect(turn.confirmation).toBe('Set Age to ≥ 60 (unknown excluded).')
  })

  it('changes nothing on unreadable output', () => {
    const turn = resolveAnswer('not json', DEU, vocab)
    expect(turn.stateAfter).toEqual(DEU)
    expect(turn.confirmation).toBe(NO_CHANGES)
    expect(turn.notUnderstood).toEqual(['The model’s answer could not be read.'])
  })

  it('hints at what Ask understands when nothing changes', () => {
    const turn = resolveAnswer('{"ops":[],"reply":"There are 5,000 samples."}', DEU, vocab)
    expect(turn.stateAfter).toEqual(DEU)
    expect(turn.confirmation).toBe(NO_CHANGES)
    expect(turn.confirmation).toContain('Try naming a country')
  })
})

describe('explainErrors', () => {
  it('maps validator errors to short sentences', () => {
    expect(
      explainErrors([
        'country: unknown value "Atlantis"',
        'set country: no valid values, operation dropped',
        'age: range outside the data (0–90), operation dropped',
        'unknown field "colour"',
        'age: min > max, bounds swapped',
        'something else',
        'something else again',
      ]),
    ).toEqual([
      '“Atlantis” is not a country in the data.',
      'The age range is outside the data (0–90).',
      'There is no filter called "colour".',
      'Part of the answer could not be used.',
    ])
  })
})

describe('buildRequest', () => {
  const turn = (i: number): Turn => ({
    id: i,
    question: `q${i}`,
    output: `{"ops":[]}`,
    opsApplied: [],
    notUnderstood: [],
    confirmation: 'No filter changes.',
    stateBefore: {},
    stateAfter: {},
  })

  it('keeps the last turns and the current filters, including manual changes', () => {
    const turns = Array.from({ length: 9 }, (_, i) => turn(i + 1))
    // The filters now (e.g. ticked by hand after the last turn), not the last turn's state.
    const manual: FilterState = { ...DEU, sex: { kind: 'set', values: ['male'] } }
    const req = buildRequest('now only women', turns, manual, vocab, schema)
    expect(req.history).toHaveLength(ASK_HISTORY_TURNS)
    expect(req.history[0]!.question).toBe('q4')
    expect(req.history.at(-1)).toEqual({
      question: 'q9',
      output: '{"ops":[]}',
      confirmation: 'No filter changes.',
    })
    expect(req.currentOps).toEqual([
      { op: 'reset' },
      { op: 'set', field: 'country', values: ['DEU'] },
      { op: 'set', field: 'sex', values: ['male'] },
    ])
    expect(req.schema).toBe(schema)
    expect(req.hints).toContain('Fields:')
  })
})

describe('applyFilterState', () => {
  it('sets only the fields that change and clears the removed ones', () => {
    const set = vi.fn()
    const age = { kind: 'range' as const, min: 60, includeUnknown: false }
    applyFilterState(
      { ...DEU, sex: { kind: 'set', values: ['male'] } },
      { ...DEU, age_years: age },
      set,
    )
    expect(set.mock.calls).toEqual([
      ['sex', null],
      ['age_years', age],
    ])
  })
})
