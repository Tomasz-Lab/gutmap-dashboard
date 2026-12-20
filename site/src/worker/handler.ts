// Worker-side message handling, independent of the Worker global so it can be unit-tested.
import { createFilterEngine, knownExtent, transferables, type FilterEngine } from '../engine'
import type { DataLoader } from './loader'
import { createRowSource, meanFieldBytes, type RowSource } from './rows'
import { buildStudyLookup } from './studies'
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
  let rowSource: RowSource | null = null
  // The latest selection, kept because `results.selection` is transferred to the main thread.
  let selection: Uint32Array | null = null
  let selectionId = 0

  return async (request) => {
    const { id } = request
    try {
      if (request.type === 'load') {
        const t0 = performance.now()
        const data = await makeLoader(request.baseUrl, !!request.versioned).load((progress) =>
          post({ type: 'progress', id, progress }),
        )
        engine = createFilterEngine(data.dataset)
        rowSource = createRowSource(data.dataset)
        selection = null
        const { rowCount } = data.dataset
        const columns: ColumnInfo[] = data.dataset.columns.map((c) => {
          const meanBytes = meanFieldBytes(c, rowCount)
          if (c.kind === 'cat') return { name: c.name, kind: c.kind, values: c.values, meanBytes }
          if (c.kind === 'num') {
            const { min, max } = knownExtent(c.values)
            return { name: c.name, kind: c.kind, extent: { min, max }, meanBytes }
          }
          return { name: c.name, kind: c.kind, meanBytes }
        })
        const info: DatasetInfo = {
          manifest: data.manifest,
          rowCount: data.dataset.rowCount,
          columns,
          countries: data.countries,
          health: data.health,
          columnMeta: data.columns,
          studies: buildStudyLookup(data.dataset),
          loadMs: performance.now() - t0,
        }
        post({ type: 'loaded', id, info })
      } else if (request.type === 'setFilters') {
        if (!engine) throw new Error('setFilters before the data finished loading')
        const results = engine.evaluate(request.filters, request.options)
        selection = results.selection.slice()
        selectionId = id
        post({ type: 'results', id, results }, transferables(results))
      } else if (request.type === 'getRows') {
        if (!rowSource || !selection) throw new Error('getRows before the first results')
        const { offset, limit, columns, sort } = request
        const rows = rowSource.rows(selection, offset, limit, columns, sort)
        post({ type: 'rows', id, selectionId, offset, total: selection.length, rows })
      } else if (request.type === 'exportSelection') {
        if (!rowSource || !selection) throw new Error('export before the first results')
        const text = rowSource.export(selection, request.format, request.columns, request.sort)
        const buffer = new TextEncoder().encode(text).buffer as ArrayBuffer
        post({ type: 'exported', id, selectionId, rowCount: selection.length, buffer }, [buffer])
      } else {
        throw new Error(`unknown request ${(request as { type: string }).type}`)
      }
    } catch (err) {
      post({ type: 'error', id, message: errorMessage(err) })
    }
  }
}
