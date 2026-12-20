// The model behind Ask mode (issues #115, #116): the panel talks to any model through this small
// interface, so the UI is built and tested with a fake (`fakeModel.ts`) while the real in-browser
// runtime is chosen and built separately. See docs/architecture.md ("Ask panel").
import type { JsonSchema, Op } from './intent'

/** Where the model is in its life cycle. */
export type ModelState = 'unsupported' | 'idle' | 'downloading' | 'ready' | 'error'

export interface ModelStatus {
  state: ModelState
  /** Download / load progress, 0–1, while `downloading` (when known). */
  progress?: number
  /** Size of the download in bytes, shown before the user agrees to it. */
  sizeBytes?: number
  /** The weights are in the browser cache: loading needs no consent and no network. */
  cached?: boolean
  /** Why the model is `unsupported` or in `error` (replaces the panel's default text). */
  message?: string
}

export interface LoadProgress {
  loadedBytes: number
  totalBytes: number
}

/** An earlier turn, as the model sees it (oldest first). */
export interface AskHistoryEntry {
  question: string
  /** The model's raw output for that question. */
  output: string
  /** What the dashboard applied, in words (`describeOps`). */
  confirmation: string
}

/** Everything one answer needs; built by `buildRequest` in `conversation.ts`. */
export interface AskRequest {
  question: string
  /** At most `ASK_HISTORY_TURNS` earlier turns of the conversation, oldest first. */
  history: AskHistoryEntry[]
  /** The filters as they are now (`stateToOps`), including changes made by hand. */
  currentOps: Op[]
  /** `vocabularyHints` for the question and the history (without the named values). */
  hints: string
  /** `namedLine` of the question alone: the exact values it names ('' when none). */
  named?: string
  /** `buildIntentSchema` for constrained decoding. */
  schema: JsonSchema
}

/**
 * An Ask model. `generate` returns the raw output (JSON text of `{ ops, reply }`); the panel
 * validates it with `validateIntent`, so the model never touches the filters directly.
 */
export interface AskModel {
  status(): ModelStatus
  /** Downloads (or loads from cache) and initialises the model. Rejects with an `AbortError` when cancelled. */
  load(onProgress: (progress: LoadProgress) => void, signal?: AbortSignal): Promise<void>
  /** One answer. Rejects with an `AbortError` when cancelled. */
  generate(request: AskRequest, signal?: AbortSignal): Promise<string>
  /** Frees the model (worker, GPU memory). */
  dispose(): void
  /** Removes the downloaded weights from the browser cache (real model only). */
  remove?(): Promise<void>
}

/** The `DOMException` an aborted `load` / `generate` rejects with. */
export function abortError(): DOMException {
  return new DOMException('The operation was aborted.', 'AbortError')
}

export function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'AbortError'
}
