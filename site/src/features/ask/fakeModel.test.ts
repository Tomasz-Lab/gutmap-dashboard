import { describe, expect, it } from 'vitest'
import type { FilterState } from '../../engine'
import { applyFilterState, ASK_EXAMPLES, buildRequest, resolveAnswer } from './conversation'
import { toEvalModel } from './eval/fromAskModel'
import questions from './eval/questions.json'
import { canonicalState, runEval, type EvalSet } from './eval/runEval'
import { createFakeModel, fakeIntent } from './fakeModel'
import { applyOps, buildIntentSchema, stateToOps, validateIntent } from './intent'
import { syntheticVocabulary } from './intent/__fixtures__/synthetic'
import { abortError, isAbortError, type AskModel, type AskRequest } from './model'

const vocab = syntheticVocabulary()
const schema = buildIntentSchema(vocab)

/** The filters the fake's answer gives from `start`. */
function after(question: string, start: FilterState = {}): FilterState {
  const { ops, errors } = validateIntent(fakeIntent(question, vocab), vocab)
  expect(errors.filter((e) => !e.includes('Atlantis'))).toEqual([])
  return canonicalState(applyOps(start, ops, vocab))
}

describe('fakeIntent', () => {
  it('understands the example questions', () => {
    expect(after(ASK_EXAMPLES[0])).toEqual({
      age_years: { kind: 'range', min: 60, includeUnknown: false },
      country_iso3: { kind: 'set', values: ['DEU'] },
      sex: { kind: 'set', values: ['female'] },
    })
    expect(after(ASK_EXAMPLES[1])).toEqual({
      health_label: { kind: 'set', values: ["Crohn's disease", 'ulcerative colitis'] },
    })
    expect(Object.keys(after(ASK_EXAMPLES[2])).sort()).toEqual([
      'age_years',
      'country_iso3',
      'health_label',
    ])
    expect(after(ASK_EXAMPLES[3])).toEqual({ antibiotics: { kind: 'set', values: ['no'] } })
  })

  it('handles follow-ups against the current filters', () => {
    const start = after('women from Germany or France')
    expect(after('now only men', start).sex).toEqual({ kind: 'set', values: ['male'] })
    expect(after('remove Germany', start).country_iso3).toEqual({
      kind: 'set',
      values: ['FRA'],
    })
    expect(after('also Japan', start).country_iso3).toEqual({
      kind: 'set',
      values: ['DEU', 'FRA', 'JPN'],
    })
    expect(after('same but older than 60', start).age_years).toEqual({
      kind: 'range',
      min: 60,
      includeUnknown: false,
    })
    expect(after('start over', start)).toEqual({})
  })

  it('passes unknown places on, so the validator reports them', () => {
    const result = validateIntent(fakeIntent('Women from Atlantis', vocab), vocab)
    expect(result.errors).toContain('country: unknown value "Atlantis"')
    expect(result.ops).toEqual([{ op: 'set', field: 'sex', values: ['female'] }])
  })
})

describe('createFakeModel', () => {
  const request = (question: string): AskRequest => buildRequest(question, [], {}, vocab, schema)

  it('downloads with progress, then answers', async () => {
    const model = createFakeModel({ vocab, loadMs: 10, answerMs: 0, sizeBytes: 1000 })
    expect(model.status()).toEqual({ state: 'idle', sizeBytes: 1000, cached: false })
    await expect(model.generate(request('Germany'))).rejects.toThrow('not loaded')
    const seen: number[] = []
    await model.load((p) => seen.push(p.loadedBytes / p.totalBytes))
    expect(seen.at(-1)).toBe(1)
    expect(model.status().state).toBe('ready')
    const turn = resolveAnswer(await model.generate(request('Germany')), {}, vocab)
    expect(turn.confirmation).toBe('Set Country to Germany.')
  })

  it('cancels a download and an answer with an AbortError', async () => {
    const model = createFakeModel({ vocab, loadMs: 1000, answerMs: 1000 })
    const controller = new AbortController()
    const loading = model.load(() => undefined, controller.signal)
    controller.abort()
    await expect(loading).rejects.toSatisfy(isAbortError)
    expect(model.status().state).toBe('idle')

    const fast = createFakeModel({ vocab, loadMs: 0, answerMs: 1000 })
    await fast.load(() => undefined)
    const asking = new AbortController()
    const answer = fast.generate(request('Germany'), asking.signal)
    asking.abort()
    await expect(answer).rejects.toSatisfy(isAbortError)
  })

  it('reports unsupported browsers and failed downloads', async () => {
    expect(createFakeModel({ vocab, unsupported: true }).status().state).toBe('unsupported')
    const failing = createFakeModel({ vocab, failLoad: true, loadMs: 10 })
    await expect(failing.load(() => undefined)).rejects.toThrow('Network error')
    expect(failing.status()).toMatchObject({ state: 'error', message: /Network error/ })
  })
})

describe('the panel request through the eval harness', () => {
  const set = questions as unknown as EvalSet

  /**
   * Answers from the eval set's expected states. It only sees what the panel sends (the
   * question and `currentOps`), so a perfect score proves that follow-ups get the right
   * current filters through `buildRequest`.
   */
  function oracle(): AskModel {
    const answers = new Map<string, FilterState>()
    const key = (q: string, state: FilterState) =>
      `${q}\u0000${JSON.stringify(canonicalState(state))}`
    for (const c of set.single) answers.set(key(c.q, c.start ?? {}), c.expected)
    for (const c of set.multi) {
      let state: FilterState = {}
      for (const t of c.turns) {
        answers.set(key(t.q, state), t.expected)
        state = t.expected
      }
    }
    return {
      status: () => ({ state: 'ready' }),
      load: () => Promise.resolve(),
      generate: (req) => {
        const current = applyOps({}, req.currentOps, vocab)
        const expected = answers.get(key(req.question, current))
        if (!expected) return Promise.reject(new Error(`no answer for ${req.question}`))
        return Promise.resolve(JSON.stringify({ ops: stateToOps(expected), reply: '' }))
      },
      dispose: () => undefined,
    }
  }

  it('scores 100% with an oracle model, single-turn and per turn', async () => {
    const report = await runEval(toEvalModel(oracle(), vocab), set, vocab)
    expect(report.single.exactRate).toBe(1)
    expect(report.multiTurns.exactRate).toBe(1)
  })

  it('runs the fake model end to end (accuracy is not a goal for the fake)', async () => {
    const model = createFakeModel({ vocab, loadMs: 0, answerMs: 0 })
    await model.load(() => undefined)
    const report = await runEval(toEvalModel(model, vocab), set, vocab)
    expect(report.single.total).toBe(set.single.length)
    expect(report.single.exactRate).toBeGreaterThan(0.3)
  })
})

describe('applyFilterState with a model answer', () => {
  it('moves the dashboard to the answer state', () => {
    const calls: [string, unknown][] = []
    const turn = resolveAnswer(JSON.stringify(fakeIntent('women', vocab)), {}, vocab)
    applyFilterState({}, turn.stateAfter, (field, filter) => calls.push([field, filter]))
    expect(calls).toEqual([['sex', { kind: 'set', values: ['female'] }]])
    expect(isAbortError(abortError())).toBe(true)
  })
})
