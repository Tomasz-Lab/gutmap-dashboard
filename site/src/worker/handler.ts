// Worker-side message handling, independent of the Worker global so it can be unit-tested.
import { createFilterEngine, knownExtent, transferables, type FilterEngine } from '../engine'
import type { DataLoader } from './loader'
import type { ColumnInfo, DatasetInfo, WorkerRequest, WorkerResponse } from './protocol'

export type Post = (message: WorkerResponse, transfer?: Transferable[]) => void

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

/** Returns a function that handles one request and replies through `post`. */
export function createWorkerHandler(
  post: Post,
  makeLoader: (baseUrl: string, versioned: boolean) => DataLoader,
): (request: WorkerRequest) => Promise<void> {
  let engine: FilterEngine | null = null

  return async (request) => {
    const { id } = request
    try {
      if (request.type === 'load') {
        const t0 = performance.now()
        const data = await makeLoader(request.baseUrl, !!request.versioned).load((progress) =>
          post({ type: 'progress', id, progress }),
        )
        engine = createFilterEngine(data.dataset)
        const columns: ColumnInfo[] = data.dataset.columns.map((c) => {
          if (c.kind === 'cat') return { name: c.name, kind: c.kind, values: c.values }
          if (c.kind === 'num') {
            const { min, max } = knownExtent(c.values)
            return { name: c.name, kind: c.kind, extent: { min, max } }
          }
          return { name: c.name, kind: c.kind }
        })
        const info: DatasetInfo = {
          manifest: data.manifest,
          rowCount: data.dataset.rowCount,
          columns,
          countries: data.countries,
          health: data.health,
          columnMeta: data.columns,
          loadMs: performance.now() - t0,
        }
        post({ type: 'loaded', id, info })
      } else if (request.type === 'setFilters') {
        if (!engine) throw new Error('setFilters before the data finished loading')
        const results = engine.evaluate(request.filters, request.options)
        post({ type: 'results', id, results }, transferables(results))
      } else {
        throw new Error(`unknown request ${(request as { type: string }).type}`)
      }
    } catch (err) {
      post({ type: 'error', id, message: errorMessage(err) })
    }
  }
}
