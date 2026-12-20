import { describe, expect, it } from 'vitest'
import type { FilterState } from '../../../engine'
import { URL_FILTER_FIELDS, sanitizeFilters } from '../../../state/urlFilters'
import { syntheticVocabulary } from '../intent/__fixtures__/synthetic'
import { stateToOps } from '../intent'
import { baselineMessages, openAiCompatibleModel } from './baselineModel'
import questions from './questions.json'
import { canonicalState, formatReport, runEval, type AskModel, type EvalSet } from './runEval'

const set = questions as unknown as EvalSet
const vocab = syntheticVocabulary()
const key = (q: string, state: FilterState) => `${q}\u0000${JSON.stringify(canonicalState(state))}`

/** Answers every question of the set correctly (from the expected states). */
function perfectModel(): AskModel {
  const answers = new Map<string, FilterState>()
  const add = (q: string, start: FilterState, expected: FilterState) => {
    const k = key(q, start)
    const previous = answers.get(k)
    if (previous && JSON.stringify(previous) !== JSON.stringify(canonicalState(expected)))
      throw new Error(`ambiguous question in the set: ${q}`)
    answers.set(k, canonicalState(expected))
  }
  for (const c of set.single) add(c.q, c.start ?? {}, c.expected)
  for (const c of set.multi) {
    let state: FilterState = {}
    for (const t of c.turns) {
      add(t.q, state, t.expected)
      state = t.expected
    }
  }
  return (q, state) => {
    const expected = answers.get(key(q, state))
    if (!expected) throw new Error(`no answer for ${q}`)
    return Promise.resolve(JSON.stringify({ ops: stateToOps(expected), reply: 'Done.' }))
  }
}

describe('eval set', () => {
  const all = [
    ...set.single.map((c) => ({ id: c.id, states: [c.expected, c.start ?? {}] })),
    ...set.multi.flatMap((c) =>
      c.turns.map((t, i) => ({ id: `${c.id}#${i}`, states: [t.expected] })),
    ),
  ]
  const urlFields = new Set<string>(URL_FILTER_FIELDS.map((f) => f.field))

  it('has about 100 single-turn questions and 20 conversations with unique ids', () => {
    expect(set.single.length).toBeGreaterThanOrEqual(100)
    expect(set.multi.length).toBeGreaterThanOrEqual(20)
    const ids = [...set.single.map((c) => c.id), ...set.multi.map((c) => c.id)]
    expect(new Set(ids).size).toBe(ids.length)
  })

  it.each(all)('$id: expected states are valid on the synthetic data', ({ states }) => {
    for (const state of states) {
      expect(sanitizeFilters(state, vocab.columns)).toBe(state)
      expect(canonicalState(state)).toEqual(state)
      for (const field of Object.keys(state)) expect(urlFields.has(field)).toBe(true)
      // The UI has no continent filter: continents are written as countries.
      expect(state['continent']).toBeUndefined()
    }
  })

  it('covers the required kinds of questions', () => {
    const tags = new Set([...set.single, ...set.multi].flatMap((c) => c.tags))
    for (const tag of [
      'country',
      'continent',
      'health',
      'abbreviation',
      'synonym',
      'sex',
      'antibiotics',
      'age-word',
      'range',
      'bmi',
      'depth',
      'study',
      'negation',
      'unknown',
      'reset',
      'combo',
      'follow-up',
    ])
      expect(tags.has(tag), tag).toBe(true)
  })
})

describe('runEval', () => {
  it('scores a perfect model at 100%', async () => {
    const report = await runEval(perfectModel(), set, vocab)
    expect(report.single).toMatchObject({ exactRate: 1, invalidRate: 0 })
    expect(report.multiTurns).toMatchObject({ exactRate: 1, invalidRate: 0 })
    expect(report.multiConversations.exactRate).toBe(1)
    for (const field of Object.values(report.perField)) expect(field.accuracy).toBe(1)
    expect(formatReport(report)).not.toContain('failures')
  })

  it('scores a wrong model low and counts invalid output', async () => {
    let n = 0
    const wrong: AskModel = (_q, _state, history) => {
      n++
      if (n % 3 === 0) return Promise.resolve('not json')
      if (n % 3 === 1) return Promise.reject(new Error('out of memory'))
      // Ignores the question and the history, and uses an unknown value.
      expect(history.every((h) => typeof h.question === 'string')).toBe(true)
      return Promise.resolve({ ops: [{ op: 'set', field: 'sex', values: ['male', 'robot'] }] })
    }
    const report = await runEval(wrong, set, vocab)
    expect(report.single.exactRate).toBeLessThan(0.1)
    expect(report.single.invalidRate).toBe(1)
    expect(report.multiConversations.exactRate).toBe(0)
    expect(report.perField['sex']!.accuracy).toBeLessThan(0.2)
    const text = formatReport(report)
    expect(text).toContain('model failed: out of memory')
    expect(text).toContain('output is not valid JSON')
    expect(text).toContain('sex: unknown value "robot"')
  })

  it('cascades conversations from the model state and passes the history', async () => {
    const seen: { q: string; state: FilterState; history: number }[] = []
    const model: AskModel = (q, state, history) => {
      seen.push({ q, state, history: history.length })
      return Promise.resolve({ ops: [{ op: 'add', field: 'country', values: ['DEU'] }] })
    }
    const report = await runEval(model, set, vocab, { include: (id) => id === 'm01' })
    expect(report.cases.map((c) => c.id)).toEqual(['m01#0', 'm01#1', 'm01#2'])
    expect(seen.map((s) => s.history)).toEqual([0, 1, 2])
    expect(seen[1]!.state).toEqual({ country_iso3: { kind: 'set', values: ['DEU'] } })
  })

  it('compares states independent of value order and inactive filters', () => {
    expect(
      canonicalState({
        sex: { kind: 'set', values: ['male', 'female'] },
        bmi: { kind: 'range', includeUnknown: true },
        country_iso3: { kind: 'set', values: [] },
      }),
    ).toEqual({ sex: { kind: 'set', values: ['female', 'male'] } })
  })
})

describe('baseline model', () => {
  it('builds a prompt with hints, history and current filters', () => {
    const messages = baselineMessages(
      vocab,
      'now only men',
      { country_iso3: { kind: 'set', values: ['DEU'] } },
      [{ question: 'German samples', output: '{"ops":[]}', state: {} }],
    )
    expect(messages.map((m) => m.role)).toEqual(['system', 'user', 'assistant', 'user'])
    expect(messages[0]!.content).toContain('DEU Germany')
    expect(messages[3]!.content).toContain(
      'Current filters: [{"op":"set","field":"country","values":["DEU"]}]',
    )
  })

  it('calls an OpenAI-compatible endpoint with the schema', async () => {
    const calls: { url: string; body: Record<string, unknown> }[] = []
    const fetchFn = ((url: string, init: RequestInit) => {
      calls.push({ url, body: JSON.parse(init.body as string) as Record<string, unknown> })
      return Promise.resolve(
        new Response(
          JSON.stringify({ choices: [{ message: { content: '{"ops":[],"reply":"x"}' } }] }),
        ),
      )
    }) as unknown as typeof fetch
    const model = openAiCompatibleModel(vocab, { url: 'http://llm/v1/', model: 'm', fetchFn })
    expect(await model('hi', {}, [])).toBe('{"ops":[],"reply":"x"}')
    expect(calls[0]!.url).toBe('http://llm/v1/chat/completions')
    expect(calls[0]!.body['response_format']).toMatchObject({ type: 'json_schema' })
  })
})
