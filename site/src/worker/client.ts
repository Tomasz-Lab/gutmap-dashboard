// Main-thread client for the data worker: promise-based, drops stale filter results.
import type { EvaluateOptions, FilterState, Results } from '../engine'
import type { LoadProgress } from './loader'
import type { DatasetInfo, WorkerRequest, WorkerResponse } from './protocol'

/** The subset of `Worker` the client uses (lets tests plug in an in-process fake). */
export interface WorkerLike {
  postMessage(message: WorkerRequest): void
  onmessage: ((event: MessageEvent<WorkerResponse>) => void) | null
  onerror: ((event: ErrorEvent) => void) | null
  terminate(): void
}

export interface EngineClient {
  /** Fetch and parse the data in the worker. Call once before `setFilters`. */
  load(onProgress?: (progress: LoadProgress) => void): Promise<DatasetInfo>
  /**
   * Evaluate filters. Resolves with the results, or with `null` when a newer `setFilters`
   * call superseded this one before its results arrived (stale results are dropped).
   */
  setFilters(filters: FilterState, options?: EvaluateOptions): Promise<Results | null>
  terminate(): void
}

export interface EngineClientOptions {
  createWorker?: () => WorkerLike
  /** `baseUrl` is a bucket prefix: read `current.json` first (ADR 0008, issue #59). */
  versioned?: boolean
}

interface Pending {
  resolve: (value: never) => void
  reject: (error: Error) => void
  onProgress?: (progress: LoadProgress) => void
}

function defaultWorker(): WorkerLike {
  return new Worker(new URL('./engine.worker.ts', import.meta.url), {
    type: 'module',
  }) as WorkerLike
}

/** Resolve `baseUrl` against the page: inside the worker it would resolve against the script. */
function absoluteUrl(baseUrl: string): string {
  const origin =
    typeof document !== 'undefined' ? document.baseURI : (globalThis.location?.href ?? undefined)
  return new URL(baseUrl, origin).href
}

export function createEngineClient(
  baseUrl: string,
  options: EngineClientOptions = {},
): EngineClient {
  const worker = (options.createWorker ?? defaultWorker)()
  const pending = new Map<number, Pending>()
  let nextId = 1
  let latestFilterId = 0

  const failAll = (error: Error) => {
    for (const p of pending.values()) p.reject(error)
    pending.clear()
  }

  worker.onmessage = (event) => {
    const msg = event.data
    const p = pending.get(msg.id)
    if (!p) return
    switch (msg.type) {
      case 'progress':
        p.onProgress?.(msg.progress)
        return
      case 'loaded':
        pending.delete(msg.id)
        p.resolve(msg.info as never)
        return
      case 'results':
        pending.delete(msg.id)
        p.resolve((msg.id === latestFilterId ? msg.results : null) as never)
        return
      case 'error':
        pending.delete(msg.id)
        p.reject(new Error(msg.message))
        return
    }
  }
  worker.onerror = (event) => {
    failAll(new Error(event.message || 'data worker failed'))
  }

  function request<T>(
    msg: WorkerRequest,
    onProgress?: (progress: LoadProgress) => void,
  ): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      pending.set(msg.id, { resolve: resolve as (v: never) => void, reject, onProgress })
      worker.postMessage(msg)
    })
  }

  return {
    load(onProgress) {
      return request<DatasetInfo>(
        {
          type: 'load',
          id: nextId++,
          baseUrl: absoluteUrl(baseUrl),
          versioned: options.versioned ?? false,
        },
        onProgress,
      )
    },
    setFilters(filters, evaluateOptions) {
      const id = nextId++
      latestFilterId = id
      return request<Results | null>({ type: 'setFilters', id, filters, options: evaluateOptions })
    },
    terminate() {
      worker.terminate()
      failAll(new Error('engine client terminated'))
    },
  }
}
