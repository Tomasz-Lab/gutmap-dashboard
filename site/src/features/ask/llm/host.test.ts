import { describe, expect, it, vi } from 'vitest'
import { completionText, createHost, stripThink, type ChatEngine } from './host'
import type { FromWorker } from './protocol'

type Choice = { finish_reason: string | null; message: { content: string | null } }

function deferred<T>() {
  let resolve!: (v: T) => void
  const promise = new Promise<T>((r) => (resolve = r))
  return { promise, resolve }
}

function setup(answers: (() => Promise<Choice>)[] = []) {
  const posted: FromWorker[] = []
  const create = vi.fn(() => {
    const next = answers.shift()
    return (next ? next() : Promise.resolve(ok('{"ops":[],"reply":""}'))).then((c) => ({
      choices: [c],
    }))
  })
  const engine: ChatEngine = {
    chat: { completions: { create } },
    interruptGenerate: vi.fn(),
  }
  const createEngine = vi.fn(
    async (_id: string, onProgress: (r: { progress: number; text: string }) => void) => {
      onProgress({ progress: 0.5, text: 'Fetching' })
      return engine
    },
  )
  const deleteCache = vi.fn(async () => undefined)
  const host = createHost({ createEngine, deleteCache, post: (m) => posted.push(m) })
  const until = (pred: (m: FromWorker) => boolean) =>
    vi.waitFor(() => expect(posted.some(pred)).toBe(true))
  return { host, posted, create, engine, createEngine, deleteCache, until }
}

const ok = (content: string, finish = 'stop'): Choice => ({
  finish_reason: finish,
  message: { content },
})
const input = { messages: [{ role: 'user' as const, content: 'hi' }], schema: '{"type":"object"}' }

describe('stripThink / completionText', () => {
  it('drops the empty think block Qwen3 writes before the JSON', () => {
    expect(stripThink('<think>\n\n</think>\n\n{"ops":[]}')).toBe('{"ops":[]}')
    expect(completionText(ok('<think></think>{"a":1}'))).toBe('{"a":1}')
  })

  it('treats a cut-off answer as a failure and an interrupted one as an abort', () => {
    expect(() => completionText(ok('{"ops":["unknown","unknown"', 'length'))).toThrow(/cut off/)
    expect(() => completionText(ok('', 'abort'))).toThrow(
      expect.objectContaining({ name: 'AbortError' }),
    )
  })
})

describe('LLM worker host', () => {
  it('loads with progress, runs a hidden warm-up, then answers with the request settings', async () => {
    const t = setup([
      async () => ok('{"ops":[],"reply":"warm"}'),
      async () => ok('<think>\n</think>{"ops":[{"op":"reset"}],"reply":"ok"}'),
    ])
    t.host.handle({ type: 'load', id: 1, modelId: 'M', warmup: input })
    await t.until((m) => m.type === 'loaded')
    expect(t.posted[0]).toEqual({ type: 'progress', id: 1, progress: 0.5, text: 'Fetching' })
    expect(t.create).toHaveBeenCalledTimes(1)
    expect(t.posted.filter((m) => m.type === 'answer')).toEqual([])

    t.host.handle({ type: 'ask', id: 2, ...input })
    await t.until((m) => m.type === 'answer')
    expect(t.posted.at(-1)).toEqual({
      type: 'answer',
      id: 2,
      text: '{"ops":[{"op":"reset"}],"reply":"ok"}',
    })
    expect(t.create).toHaveBeenLastCalledWith({
      messages: input.messages,
      temperature: 0,
      max_tokens: 200,
      response_format: { type: 'json_object', schema: input.schema },
      extra_body: { enable_thinking: false },
      stream: false,
    })
    expect(t.createEngine).toHaveBeenCalledTimes(1)
  })

  it('reports a failed load and can load again', async () => {
    const t = setup()
    t.createEngine.mockRejectedValueOnce(new Error('Device lost: out of memory'))
    t.host.handle({ type: 'load', id: 1, modelId: 'M' })
    await t.until((m) => m.type === 'error')
    expect(t.posted.at(-1)).toMatchObject({ id: 1, message: 'Device lost: out of memory' })
    t.host.handle({ type: 'load', id: 2, modelId: 'M' })
    await t.until((m) => m.type === 'loaded' && m.id === 2)
    expect(t.createEngine).toHaveBeenCalledTimes(2)
  })

  it('fails a cut-off answer', async () => {
    const t = setup([async () => ok('{"ops":[', 'length')])
    t.host.handle({ type: 'load', id: 1, modelId: 'M' })
    t.host.handle({ type: 'ask', id: 2, ...input })
    await t.until((m) => m.type === 'error')
    expect(t.posted.at(-1)).toMatchObject({
      type: 'error',
      id: 2,
      message: expect.stringMatching(/cut off/),
    })
  })

  it('answers one question at a time, and cancel interrupts the running one', async () => {
    const first = deferred<Choice>()
    const t = setup([() => first.promise, async () => ok('{"ops":[],"reply":"second"}')])
    t.host.handle({ type: 'load', id: 1, modelId: 'M' })
    await t.until((m) => m.type === 'loaded')
    t.host.handle({ type: 'ask', id: 2, ...input })
    t.host.handle({ type: 'ask', id: 3, ...input })
    await vi.waitFor(() => expect(t.create).toHaveBeenCalledTimes(1))
    t.host.handle({ type: 'cancel', id: 2 })
    await vi.waitFor(() => expect(t.engine.interruptGenerate).toHaveBeenCalled())
    first.resolve(ok('{"ops":[', 'abort'))
    await t.until((m) => m.type === 'answer')
    expect(t.posted.filter((m) => m.type !== 'progress' && m.type !== 'loaded')).toEqual([
      { type: 'error', id: 2, message: 'The operation was aborted.', name: 'AbortError' },
      { type: 'answer', id: 3, text: '{"ops":[],"reply":"second"}' },
    ])
  })

  it('skips a question cancelled while queued', async () => {
    const t = setup()
    t.host.handle({ type: 'load', id: 1, modelId: 'M' })
    t.host.handle({ type: 'ask', id: 2, ...input })
    t.host.handle({ type: 'cancel', id: 2 })
    await t.until((m) => m.type === 'error')
    expect(t.posted.at(-1)).toMatchObject({ id: 2, name: 'AbortError' })
    expect(t.create).not.toHaveBeenCalled()
  })

  it('refuses to answer before load and deletes the cache on request', async () => {
    const t = setup()
    t.host.handle({ type: 'ask', id: 1, ...input })
    await t.until((m) => m.type === 'error')
    expect(t.posted.at(-1)).toMatchObject({ id: 1, message: 'The model is not loaded.' })
    t.host.handle({ type: 'delete', id: 2, modelId: 'M' })
    await t.until((m) => m.type === 'deleted')
    expect(t.deleteCache).toHaveBeenCalledWith('M')
  })
})
