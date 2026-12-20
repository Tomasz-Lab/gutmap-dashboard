// Runs in jsdom (default) so `document.baseURI` exists. The worker is replaced by an in-process
// fake wired to the real handler, so the protocol is exercised end to end without a Worker.
import { describe, expect, it } from 'vitest'
import { categoricalColumn, createDataset, numericColumn, textColumn } from '../engine'
import { createEngineClient, type WorkerLike } from './client'
import { createWorkerHandler } from './handler'
import type { DataLoader, LoadedData } from './loader'
import type { WorkerRequest, WorkerResponse } from './protocol'

function loadedData(): LoadedData {
  return {
    manifest: {
      schema_version: 1,
      data_version: 'test',
      source: 'synthetic',
      created_at: '2026-12-18T12:00:00Z',
      row_count: 3,
      files: { samples: 'samples.parquet' },
    },
    dataset: createDataset([
      textColumn('run_accession', ['R1', 'R2', 'R3'], 'id'),
      categoricalColumn('sex', ['female', 'male', 'unknown']),
      numericColumn('age_years', [30, NaN, 50]),
    ]),
    countries: [],
    health: { groups: [], labels: [] },
    columns: null,
  }
}

const okLoader: DataLoader = {
  async load(onProgress) {
    onProgress?.({ stage: 'samples', loaded: 10, total: 20 })
    return loadedData()
  },
}

function fakeWorker(makeLoader: (baseUrl: string) => DataLoader) {
  const sent: WorkerResponse[] = []
  const worker: WorkerLike = {
    onmessage: null,
    onerror: null,
    postMessage(msg: WorkerRequest) {
      void handle(structuredClone(msg))
    },
    terminate() {},
  }
  const handle = createWorkerHandler((msg) => {
    sent.push(msg)
    queueMicrotask(() => worker.onmessage?.({ data: msg } as MessageEvent<WorkerResponse>))
  }, makeLoader)
  return { worker, sent }
}

describe('worker handler', () => {
  it('rejects setFilters before load and unknown requests', async () => {
    const sent: WorkerResponse[] = []
    const handle = createWorkerHandler(
      (m) => sent.push(m),
      () => okLoader,
    )
    await handle({ type: 'setFilters', id: 1, filters: {} })
    await handle({ type: 'nope', id: 2 } as unknown as WorkerRequest)
    expect(sent).toEqual([
      { type: 'error', id: 1, message: expect.stringMatching(/before the data/) },
      { type: 'error', id: 2, message: 'unknown request nope' },
    ])
  })

  it('reports loader failures as errors', async () => {
    const sent: WorkerResponse[] = []
    const failing: DataLoader = {
      load: () => Promise.reject(new Error('boom')),
    }
    const handle = createWorkerHandler(
      (m) => sent.push(m),
      () => failing,
    )
    await handle({ type: 'load', id: 1, baseUrl: 'x' })
    expect(sent).toEqual([{ type: 'error', id: 1, message: 'boom' }])
    const nonError: DataLoader = { load: () => Promise.reject('plain') }
    await createWorkerHandler(
      (m) => sent.push(m),
      () => nonError,
    )({ type: 'load', id: 2, baseUrl: 'x' })
    expect(sent.at(-1)).toEqual({ type: 'error', id: 2, message: 'plain' })
  })

  it('transfers result buffers', async () => {
    const transfers: Transferable[][] = []
    const handle = createWorkerHandler(
      (_m, t) => transfers.push(t ?? []),
      () => okLoader,
    )
    await handle({ type: 'load', id: 1, baseUrl: 'x' })
    await handle({ type: 'setFilters', id: 2, filters: {} })
    expect(transfers.at(-1)!.length).toBeGreaterThan(0)
  })
})

describe('createEngineClient', () => {
  it('loads with progress, resolving the base URL against the page', async () => {
    let requestedBase = ''
    const { worker } = fakeWorker((baseUrl) => {
      requestedBase = baseUrl
      return okLoader
    })
    const client = createEngineClient('data/', { createWorker: () => worker })
    const progress: number[] = []
    const info = await client.load((p) => progress.push(p.loaded))
    expect(requestedBase).toBe(new URL('data/', document.baseURI).href)
    expect(progress).toEqual([10])
    expect(info.rowCount).toBe(3)
    expect(info.columns).toEqual([
      { name: 'run_accession', kind: 'id', meanBytes: 2 },
      { name: 'sex', kind: 'cat', values: ['unknown', 'female', 'male'], meanBytes: 17 / 3 },
      { name: 'age_years', kind: 'num', extent: { min: 30, max: 50 }, meanBytes: 4 / 3 },
    ])
    expect(info.loadMs).toBeGreaterThanOrEqual(0)
  })

  it('returns results and drops superseded ones', async () => {
    const { worker } = fakeWorker(() => okLoader)
    const client = createEngineClient('/data/', { createWorker: () => worker })
    await client.load()
    const first = client.setFilters({ sex: { kind: 'set', values: ['female'] } })
    const second = client.setFilters({ sex: { kind: 'set', values: ['male'] } })
    expect(await first).toBeNull()
    const r = await second
    expect(r?.selectedCount).toBe(1)
    expect([...r!.selection]).toEqual([1])
  })

  it('rejects on worker errors and when terminated', async () => {
    const { worker } = fakeWorker(() => ({ load: () => Promise.reject(new Error('404')) }))
    const client = createEngineClient('/data/', { createWorker: () => worker })
    await expect(client.load()).rejects.toThrow('404')

    const silent: WorkerLike = {
      onmessage: null,
      onerror: null,
      postMessage() {},
      terminate() {},
    }
    const c2 = createEngineClient('/data/', { createWorker: () => silent })
    const pendingLoad = c2.load()
    silent.onerror?.({ message: 'crashed' } as ErrorEvent)
    await expect(pendingLoad).rejects.toThrow('crashed')
    const pendingFilters = c2.setFilters({})
    c2.terminate()
    await expect(pendingFilters).rejects.toThrow(/terminated/)
  })

  it('ignores messages for unknown requests', () => {
    const { worker } = fakeWorker(() => okLoader)
    createEngineClient('/data/', { createWorker: () => worker })
    expect(() =>
      worker.onmessage?.({
        data: { type: 'results', id: 999, results: {} },
      } as MessageEvent<WorkerResponse>),
    ).not.toThrow()
  })
})
