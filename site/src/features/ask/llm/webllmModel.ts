// The real Ask model (issues #115, #118): an `AskModel` on the main thread that drives the LLM
// worker (`llm.worker.ts`). Support and the cache are checked first, without WebLLM; the worker
// (and WebLLM's ~2 MB) is created only by `load`, which the panel calls after consent or when
// the model is already cached.
import { buildRequest } from '../conversation'
import { buildIntentSchema, type Vocabulary } from '../intent'
import { abortError, type AskModel, type AskRequest, type ModelStatus } from '../model'
import { ASK_MODEL_ID, ASK_MODELS, type AskModelId, type AskModelInfo } from './config'
import { buildMessages } from './prompt'
import type { CompletionInput, FromWorker, ToWorker } from './protocol'
import { checkAskSupport, explainLoadError, isModelCached, type SupportResult } from './support'

export interface WebLlmModelOptions {
  vocab: Vocabulary
  modelId?: AskModelId
  /** Creates the worker (tests pass a fake). */
  createWorker?: () => Worker
  checkSupport?: () => Promise<SupportResult>
  isCached?: (info: AskModelInfo) => Promise<boolean>
}

/** The AskModel plus "Remove downloaded model". */
export interface WebLlmModel extends AskModel {
  readonly info: AskModelInfo
}

function defaultWorker(): Worker {
  return new Worker(new URL('./llm.worker.ts', import.meta.url), {
    type: 'module',
    name: 'gutmap-ask-llm',
  })
}

interface Pending {
  resolve(value: string): void
  reject(err: Error): void
  progress?(fraction: number): void
}

function errorOf(message: Extract<FromWorker, { type: 'error' }>): Error {
  if (message.name === 'AbortError') return abortError()
  const err = new Error(message.message)
  if (message.name) err.name = message.name
  return err
}

/** The schema string of a schema object, built once so the engine caches the grammar. */
const schemaStrings = new WeakMap<object, string>()
function schemaString(schema: object): string {
  let s = schemaStrings.get(schema)
  if (s === undefined) {
    s = JSON.stringify(schema)
    schemaStrings.set(schema, s)
  }
  return s
}

export async function createWebLlmModel(options: WebLlmModelOptions): Promise<WebLlmModel> {
  const info = ASK_MODELS[options.modelId ?? ASK_MODEL_ID]
  const support = await (options.checkSupport ?? checkAskSupport)()
  const cached = support.supported && (await (options.isCached ?? isModelCached)(info))
  const createWorker = options.createWorker ?? defaultWorker
  const schema = buildIntentSchema(options.vocab)

  let status: ModelStatus = support.supported
    ? { state: 'idle', sizeBytes: info.sizeBytes, cached }
    : { state: 'unsupported', message: support.message }
  let worker: Worker | null = null
  let nextId = 1
  const pending = new Map<number, Pending>()

  function rejectAll(err: Error) {
    for (const p of pending.values()) p.reject(err)
    pending.clear()
  }

  function stopWorker() {
    worker?.terminate()
    worker = null
  }

  function ensureWorker(): Worker {
    if (worker) return worker
    const w = createWorker()
    w.onmessage = (event: MessageEvent<FromWorker>) => {
      const message = event.data
      const p = pending.get(message.id)
      if (!p) return
      switch (message.type) {
        case 'progress':
          p.progress?.(message.progress)
          return
        case 'loaded':
        case 'deleted':
          pending.delete(message.id)
          p.resolve('')
          return
        case 'answer':
          pending.delete(message.id)
          p.resolve(message.text)
          return
        case 'error':
          pending.delete(message.id)
          p.reject(errorOf(message))
      }
    }
    w.onerror = (event) => {
      event.preventDefault?.()
      rejectAll(new Error(event.message || 'The model worker failed to start.'))
      stopWorker()
    }
    worker = w
    return w
  }

  /** Sends a request and waits for its reply; `signal` cancels it (`onAbort` runs first). */
  function request(
    build: (id: number) => ToWorker,
    signal: AbortSignal | undefined,
    onAbort: (id: number) => void,
    progress?: (fraction: number) => void,
  ): Promise<string> {
    if (signal?.aborted) return Promise.reject(abortError())
    const w = ensureWorker()
    const id = nextId++
    return new Promise<string>((resolve, reject) => {
      const abort = () => {
        if (!pending.delete(id)) return
        onAbort(id)
        reject(abortError())
      }
      signal?.addEventListener('abort', abort, { once: true })
      const done = () => signal?.removeEventListener('abort', abort)
      pending.set(id, {
        resolve: (v) => (done(), resolve(v)),
        reject: (e) => (done(), reject(e)),
        ...(progress ? { progress } : {}),
      })
      w.postMessage(build(id))
    })
  }

  const warmup: CompletionInput = {
    messages: buildMessages(buildRequest('Samples from Europe', [], {}, options.vocab, schema)),
    schema: schemaString(schema),
  }

  const model: WebLlmModel = {
    info,
    status: () => status,

    async load(onProgress, signal) {
      if (status.state === 'unsupported') throw new Error(status.message ?? 'Not supported.')
      if (status.state === 'ready') return
      const before = status
      status = { ...before, state: 'downloading', progress: 0 }
      try {
        await request(
          (id) => ({ type: 'load', id, modelId: info.id, warmup }),
          signal,
          // WebLLM cannot stop a download: drop the worker (files fetched so far stay cached).
          () => stopWorker(),
          (fraction) => {
            status = { ...status, progress: fraction }
            onProgress({ loadedBytes: fraction * info.sizeBytes, totalBytes: info.sizeBytes })
          },
        )
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          status = before
          throw err
        }
        stopWorker()
        const message = explainLoadError((err as Error).message, info)
        status = { ...before, state: 'error', message }
        throw new Error(message, { cause: err })
      }
      status = { state: 'ready', sizeBytes: info.sizeBytes, cached: true }
      // Ask the browser not to evict the 1–2 GB under storage pressure (best effort).
      void navigator.storage?.persist?.().catch(() => undefined)
    },

    generate(req: AskRequest, signal) {
      if (status.state !== 'ready') return Promise.reject(new Error('The model is not loaded.'))
      return request(
        (id) => ({
          type: 'ask',
          id,
          messages: buildMessages(req),
          schema: schemaString(req.schema),
        }),
        signal,
        (id) => worker?.postMessage({ type: 'cancel', id } satisfies ToWorker),
      )
    },

    async remove() {
      if (status.state === 'unsupported') return
      await request(
        (id) => ({ type: 'delete', id, modelId: info.id }),
        undefined,
        () => undefined,
      )
      stopWorker()
      rejectAll(abortError())
      status = { state: 'idle', sizeBytes: info.sizeBytes, cached: false }
    },

    dispose() {
      rejectAll(abortError())
      stopWorker()
      if (status.state !== 'unsupported')
        status = { state: 'idle', sizeBytes: info.sizeBytes, cached: status.state === 'ready' }
    },
  }
  return model
}
