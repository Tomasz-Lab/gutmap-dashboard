// Messages between the Ask model (main thread, `webllmModel.ts`) and the LLM worker
// (`llm.worker.ts`). The main thread never imports `@mlc-ai/web-llm`: only the worker does, so
// its ~2 MB ship once, in a lazy chunk loaded after the user agrees to the download.

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

/** One completion: the messages and the JSON schema (a stable string, so its grammar is cached). */
export interface CompletionInput {
  messages: ChatMessage[]
  schema: string
}

export type ToWorker =
  /** Download (or load from cache) and initialise the model, then run `warmup` hidden. */
  | { type: 'load'; id: number; modelId: string; warmup?: CompletionInput }
  | ({ type: 'ask'; id: number } & CompletionInput)
  /** Stops the answer `id` (queued or running). */
  | { type: 'cancel'; id: number }
  /** Removes the model's weights, library and config from the browser cache. */
  | { type: 'delete'; id: number; modelId: string }

export type FromWorker =
  | { type: 'progress'; id: number; progress: number; text: string }
  | { type: 'loaded'; id: number }
  | { type: 'answer'; id: number; text: string }
  | { type: 'deleted'; id: number }
  /** `name` is `AbortError` for a cancelled answer. */
  | { type: 'error'; id: number; message: string; name?: string }
