/// <reference lib="webworker" />
// The LLM worker (issue #115): WebLLM's `MLCEngine` runs here, behind the small protocol in
// `protocol.ts`. This file (and with it `@mlc-ai/web-llm`) is a lazy chunk, created only after
// the user agrees to the download or when the model is already cached.
import { CreateMLCEngine, deleteModelAllInfoInCache } from '@mlc-ai/web-llm'
import { createHost } from './host'
import type { FromWorker, ToWorker } from './protocol'

declare const self: DedicatedWorkerGlobalScope

const host = createHost({
  createEngine: (modelId, onProgress) =>
    CreateMLCEngine(modelId, { initProgressCallback: onProgress }),
  deleteCache: (modelId) => deleteModelAllInfoInCache(modelId),
  post: (message: FromWorker) => self.postMessage(message),
})

self.onmessage = (event: MessageEvent<ToWorker>) => host.handle(event.data)
