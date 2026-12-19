// Engine clients for UI tests: the real worker handler and engine run in-process, so no
// Worker is needed (jsdom has none). The dataset mirrors `parquetFixture.ts`; it is built with
// the column builders because hyparquet-writer trips over jsdom's cross-realm Uint8Array (the
// Parquet path is covered by the node-environment loader tests).
import { createEngineClient, type EngineClient, type WorkerLike } from '../worker/client'
import { createWorkerHandler } from '../worker/handler'
import { categoricalColumn, createDataset, numericColumn, textColumn } from '../engine'
import type { DataLoader, LoadedData } from '../worker/loader'
import type { WorkerRequest, WorkerResponse } from '../worker/protocol'

export const fixtureLoader: DataLoader = {
  async load(onProgress) {
    onProgress?.({ stage: 'samples', loaded: 500_000, total: 1_000_000 })
    const dataset = createDataset([
      textColumn('run_accession', ['SRRSYN1', 'SRRSYN2', 'SRRSYN3'], 'id'),
      categoricalColumn('study_accession', ['PRJSYN1', 'PRJSYN1', 'PRJSYN2']),
      categoricalColumn('country_iso3', ['SWE', 'unknown', 'USA']),
      categoricalColumn('sex', ['female', 'male', 'unknown']),
      numericColumn('age_years', [31.5, null, 2]),
    ])
    const data: LoadedData = {
      manifest: {
        schema_version: 1,
        data_version: 'fixture',
        source: 'synthetic',
        created_at: '2026-12-18T12:00:00Z',
        row_count: dataset.rowCount,
        files: { samples: 'samples.parquet' },
      },
      dataset,
      countries: [
        { iso3: 'SWE', name: 'Sweden', continent: 'Europe' },
        { iso3: 'USA', name: 'United States', continent: 'North America' },
      ],
      health: { groups: [{ id: 'unknown', label: 'Unknown' }], labels: [] },
      columns: null,
    }
    return data
  },
}

/** A client whose worker is the real handler, run in-process. */
export function inProcessClient(loader: DataLoader = fixtureLoader): EngineClient {
  return createEngineClient('data/', {
    createWorker: () => {
      const worker: WorkerLike = {
        onmessage: null,
        onerror: null,
        postMessage(msg: WorkerRequest) {
          void handle(structuredClone(msg))
        },
        terminate() {},
      }
      const handle = createWorkerHandler(
        (msg: WorkerResponse) => {
          queueMicrotask(() => worker.onmessage?.({ data: msg } as MessageEvent<WorkerResponse>))
        },
        () => loader,
      )
      return worker
    },
  })
}

/** A loader that fails with `message`. */
export function failingLoader(message: string): DataLoader {
  return {
    load: () => Promise.reject(new Error(message)),
  }
}

/** A client whose load never finishes (the loading state). */
export function pendingClient(): EngineClient {
  return {
    load: () => new Promise(() => {}),
    setFilters: () => new Promise(() => {}),
    terminate() {},
  }
}
