// Main-thread client for the data worker: promise-based, drops stale filter results.
import type { EvaluateOptions, FilterState, Results } from '../engine'
import type { LoadProgress } from './loader'
import type { DatasetInfo, WorkerRequest, WorkerResponse } from './protocol'
import type { CellValue, ExportFormat, RowsSort } from './rows'

export interface RowsRequest {
  offset: number
  limit: number
  /** Column names, in output order. */
  columns: string[]
  sort?: RowsSort | null
}

export interface RowsPage {
  offset: number
  /** Rows in the selection the page comes from. */
  total: number
  rows: CellValue[][]
}

export interface ExportRequest {
  format: ExportFormat
  /** `metadata-csv` only: columns to write (default: all, in file order). */
  columns?: string[]
  /** Row order (default: dataset order). */
  sort?: RowsSort | null
}

export interface ExportedFile {
  /** UTF-8 file content. */
  buffer: ArrayBuffer
  /** Data rows written (the selection size; header not counted). */
  rowCount: number
}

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
  /**
   * Rows of the current selection (#31). Resolves `null` when the rows would come from a
   * selection other than the latest `setFilters` one. Optional so test fakes may omit it.
   */
  getRows?(request: RowsRequest): Promise<RowsPage | null>
  /** The current selection as a file (#32); `null` when superseded like `getRows`. */
  exportSelection?(request: ExportRequest): Promise<ExportedFile | null>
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
      case 'rows':
        pending.delete(msg.id)
        p.resolve(
          (msg.selectionId === latestFilterId
            ? { offset: msg.offset, total: msg.total, rows: msg.rows }
            : null) as never,
        )
        return
      case 'exported':
        pending.delete(msg.id)
        p.resolve(
          (msg.selectionId === latestFilterId
            ? { buffer: msg.buffer, rowCount: msg.rowCount }
            : null) as never,
        )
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
    getRows({ offset, limit, columns, sort }) {
      return request<RowsPage | null>({
        type: 'getRows',
        id: nextId++,
        offset,
        limit,
        columns,
        sort: sort ?? null,
      })
    },
    exportSelection({ format, columns, sort }) {
      return request<ExportedFile | null>({
        type: 'exportSelection',
        id: nextId++,
        format,
        columns,
        sort: sort ?? null,
      })
    },
    terminate() {
      worker.terminate()
      failAll(new Error('engine client terminated'))
    },
  }
}
