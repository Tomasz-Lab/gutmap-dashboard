import { describe, expect, it, vi } from 'vitest'
import { buildRequest } from '../conversation'
import { buildIntentSchema } from '../intent'
import { syntheticVocabulary } from '../intent/__fixtures__/synthetic'
import { isAbortError } from '../model'
import { ASK_MODELS } from './config'
import type { FromWorker, ToWorker } from './protocol'
import { checkAskSupport, explainLoadError, isModelCached } from './support'
import { createWebLlmModel } from './webllmModel'

const vocab = syntheticVocabulary()
const schema = buildIntentSchema(vocab)
const info = ASK_MODELS['Qwen3-4B-q4f16_1-MLC']

/** A Worker stand-in: records messages; `reply` answers as the worker would. */
class FakeWorker {
  sent: ToWorker[] = []
  terminated = false
  onmessage: ((event: MessageEvent<FromWorker>) => void) | null = null
  onerror: ((event: ErrorEvent) => void) | null = null
  postMessage(message: ToWorker) {
    this.sent.push(message)
  }
  terminate() {
    this.terminated = true
  }
  reply(message: FromWorker) {
    this.onmessage?.({ data: message } as MessageEvent<FromWorker>)
  }
  last<T extends ToWorker['type']>(type: T) {
    return this.sent.filter((m) => m.type === type).at(-1) as Extract<ToWorker, { type: T }>
  }
}

async function setup(cached = false) {
  const workers: FakeWorker[] = []
  const model = await createWebLlmModel({
    vocab,
    checkSupport: async () => ({ supported: true }),
    isCached: async () => cached,
    createWorker: () => {
      const w = new FakeWorker()
      workers.push(w)
      return w as unknown as Worker
    },
  })
  return { model, workers }
}

const request = (q = 'women') => buildRequest(q, [], {}, vocab, schema)

describe('createWebLlmModel', () => {
  it('starts idle with the size and creates no worker before load', async () => {
    const { model, workers } = await setup()
    expect(model.status()).toEqual({ state: 'idle', sizeBytes: info.sizeBytes, cached: false })
    expect(workers).toHaveLength(0)
    expect((await setup(true)).model.status().cached).toBe(true)
  })

  it('reports an unsupported browser with its message', async () => {
    const model = await createWebLlmModel({
      vocab,
      checkSupport: async () => ({ supported: false, reason: 'no-webgpu', message: 'No GPU.' }),
    })
    expect(model.status()).toEqual({ state: 'unsupported', message: 'No GPU.' })
    await expect(model.load(() => undefined)).rejects.toThrow('No GPU.')
  })

  it('loads with progress in bytes and a warm-up, then answers', async () => {
    const { model, workers } = await setup()
    const onProgress = vi.fn()
    const loading = model.load(onProgress)
    const w = workers[0]!
    const load = w.last('load')
    expect(load).toMatchObject({ modelId: info.id })
    expect(load.warmup?.schema).toBe(JSON.stringify(schema))
    w.reply({ type: 'progress', id: load.id, progress: 0.5, text: '' })
    expect(onProgress).toHaveBeenCalledWith({
      loadedBytes: info.sizeBytes / 2,
      totalBytes: info.sizeBytes,
    })
    expect(model.status()).toMatchObject({ state: 'downloading', progress: 0.5 })
    w.reply({ type: 'loaded', id: load.id })
    await loading
    expect(model.status()).toEqual({ state: 'ready', sizeBytes: info.sizeBytes, cached: true })

    const answer = model.generate(request('Danish women'))
    const ask = w.last('ask')
    expect(ask.messages.at(-1)!.content).toContain('Question: Danish women')
    expect(ask.schema).toBe(load.warmup!.schema)
    w.reply({ type: 'answer', id: ask.id, text: '{"ops":[],"reply":""}' })
    await expect(answer).resolves.toBe('{"ops":[],"reply":""}')
  })

  it('cancelling a download drops the worker and returns to the consent state', async () => {
    const { model, workers } = await setup()
    const controller = new AbortController()
    const loading = model.load(() => undefined, controller.signal)
    controller.abort()
    await expect(loading).rejects.toSatisfy(isAbortError)
    expect(workers[0]!.terminated).toBe(true)
    expect(model.status().state).toBe('idle')
  })

  it('a failed load (out of memory) becomes an error in words, and retry uses a new worker', async () => {
    const { model, workers } = await setup()
    const loading = model.load(() => undefined)
    workers[0]!.reply({
      type: 'error',
      id: workers[0]!.last('load').id,
      message: 'GPUDevice was lost: out of memory',
    })
    await expect(loading).rejects.toThrow(/ran out of graphics memory/)
    expect(model.status()).toMatchObject({ state: 'error' })
    expect(workers[0]!.terminated).toBe(true)
    void model.load(() => undefined)
    expect(workers).toHaveLength(2)
  })

  it('cancelling an answer sends cancel and rejects at once', async () => {
    const { model, workers } = await setup()
    const loading = model.load(() => undefined)
    const w = workers[0]!
    w.reply({ type: 'loaded', id: w.last('load').id })
    await loading
    const controller = new AbortController()
    const answer = model.generate(request(), controller.signal)
    controller.abort()
    await expect(answer).rejects.toSatisfy(isAbortError)
    expect(w.last('cancel')).toEqual({ type: 'cancel', id: w.last('ask').id })
  })

  it('removes the downloaded model and goes back to the consent state', async () => {
    const { model, workers } = await setup(true)
    const loading = model.load(() => undefined)
    const w = workers[0]!
    w.reply({ type: 'loaded', id: w.last('load').id })
    await loading
    const removing = model.remove!()
    w.reply({ type: 'deleted', id: w.last('delete').id })
    await removing
    expect(w.last('delete').modelId).toBe(info.id)
    expect(w.terminated).toBe(true)
    expect(model.status()).toEqual({ state: 'idle', sizeBytes: info.sizeBytes, cached: false })
  })
})

describe('checkAskSupport', () => {
  const nav = (gpu: unknown, deviceMemory?: number) =>
    ({ gpu, ...(deviceMemory ? { deviceMemory } : {}) }) as unknown as Navigator
  const adapter = (features: string[]) => ({ features: new Set(features) })

  it('needs WebGPU, an adapter, shader-f16 and enough memory', async () => {
    expect(await checkAskSupport(nav(undefined))).toMatchObject({ reason: 'no-webgpu' })
    expect(await checkAskSupport(nav({ requestAdapter: async () => null }))).toMatchObject({
      reason: 'no-adapter',
    })
    expect(
      await checkAskSupport(nav({ requestAdapter: () => Promise.reject(new Error('x')) })),
    ).toMatchObject({ reason: 'no-adapter' })
    expect(await checkAskSupport(nav({ requestAdapter: async () => adapter([]) }))).toMatchObject({
      reason: 'no-shader-f16',
    })
    expect(
      await checkAskSupport(nav({ requestAdapter: async () => adapter(['shader-f16']) }, 2)),
    ).toMatchObject({ reason: 'low-memory' })
    expect(
      await checkAskSupport(nav({ requestAdapter: async () => adapter(['shader-f16']) }, 8)),
    ).toEqual({ supported: true })
  })

  it('names browsers that work', async () => {
    const result = await checkAskSupport(nav(undefined))
    expect(!result.supported && result.message).toMatch(/Chrome or Edge.*Safari 26/)
  })
})

describe('isModelCached / explainLoadError', () => {
  it('is true only when the manifest and every shard it lists are cached', async () => {
    expect(await isModelCached(info)).toBe(false)
    const base = `${info.url}/resolve/main/`
    let stored = [
      `${base}tensor-cache.json`,
      `${base}params_shard_0.bin`,
      `${base}params_shard_1.bin`,
    ]
    const manifest = {
      records: [{ dataPath: 'params_shard_0.bin' }, { dataPath: 'params_shard_1.bin' }],
    }
    const cache = {
      match: async (url: string) =>
        stored.includes(url) && url.endsWith('tensor-cache.json')
          ? new Response(JSON.stringify(manifest))
          : undefined,
      keys: async () => stored.map((url) => new Request(url)),
    }
    vi.stubGlobal('caches', { has: async () => true, open: async () => cache })
    try {
      expect(await isModelCached(info)).toBe(true)
      expect(await isModelCached(ASK_MODELS['Qwen3.5-2B-q4f16_1-MLC'])).toBe(false)
      // A cancelled download: the manifest and one shard only.
      stored = stored.slice(0, 2)
      expect(await isModelCached(info)).toBe(false)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('explains common load errors', () => {
    expect(explainLoadError('Failed to fetch', info)).toMatch(/could not be downloaded/)
    expect(explainLoadError('requires shader-f16', info)).toMatch(/16-bit shaders/)
    expect(explainLoadError('something else', info)).toBe('something else')
  })
})
