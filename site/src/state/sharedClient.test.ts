import { describe, expect, it, vi } from 'vitest'
import type { EngineClient } from '../worker/client'
import type { LoadProgress } from '../worker/loader'
import type { DatasetInfo } from '../worker/protocol'
import { createSharedClients } from './sharedClient'

const source = { baseUrl: '/data/', versioned: false }
const INFO = { rowCount: 3 } as unknown as DatasetInfo

/** A fake client whose load the test settles by hand. */
function fakeClient() {
  let resolve!: (info: DatasetInfo) => void
  let reject!: (err: Error) => void
  let onProgress: ((p: LoadProgress) => void) | undefined
  const client = {
    load: vi.fn((cb?: (p: LoadProgress) => void) => {
      onProgress = cb
      return new Promise<DatasetInfo>((res, rej) => {
        resolve = res
        reject = rej
      })
    }),
    setFilters: vi.fn(async () => null),
    getRows: vi.fn(async () => null),
    exportSelection: vi.fn(async () => null),
    terminate: vi.fn(),
  } satisfies EngineClient
  return {
    client,
    resolve: (info = INFO) => resolve(info),
    reject: (message = 'boom') => reject(new Error(message)),
    progress: (p: LoadProgress) => onProgress?.(p),
  }
}

function setup() {
  const made: ReturnType<typeof fakeClient>[] = []
  const factory = vi.fn(() => {
    const fake = fakeClient()
    made.push(fake)
    return fake.client
  })
  return { shared: createSharedClients(factory), factory, made }
}

const progress = (loaded: number) => ({ loaded, total: 10 }) as unknown as LoadProgress

describe('createSharedClients', () => {
  it('a dashboard entry reuses the preloaded client: one worker, one load', async () => {
    const { shared, factory, made } = setup()
    shared.preload(source)
    shared.preload(source)
    expect(factory).toHaveBeenCalledOnce()
    made[0]!.resolve()

    const handle = shared.createClient(source)
    await expect(handle.load()).resolves.toBe(INFO)
    expect(factory).toHaveBeenCalledOnce()
    expect(made[0]!.client.load).toHaveBeenCalledOnce()

    await handle.setFilters({})
    expect(made[0]!.client.setFilters).toHaveBeenCalledWith({}, undefined)
    await handle.getRows!({ offset: 0, limit: 1, columns: [] })
    expect(made[0]!.client.getRows).toHaveBeenCalled()
  })

  it('attaching mid-load replays the latest progress and follows the rest', async () => {
    const { shared, made } = setup()
    shared.preload(source)
    made[0]!.progress(progress(3))
    const onProgress = vi.fn()
    const loading = shared.createClient(source).load(onProgress)
    expect(onProgress).toHaveBeenLastCalledWith(progress(3))
    made[0]!.progress(progress(7))
    expect(onProgress).toHaveBeenLastCalledWith(progress(7))
    made[0]!.resolve()
    await expect(loading).resolves.toBe(INFO)
  })

  it('terminate only detaches: the worker stays for the next entry (back/forward)', async () => {
    const { shared, factory, made } = setup()
    const first = shared.createClient(source)
    made[0]!.resolve()
    await first.load()
    first.terminate()
    expect(made[0]!.client.terminate).not.toHaveBeenCalled()

    await expect(shared.createClient(source).load()).resolves.toBe(INFO)
    expect(factory).toHaveBeenCalledOnce()
  })

  it('a failed preload falls back to a fresh load on entry', async () => {
    const { shared, factory, made } = setup()
    shared.preload(source)
    const loading = shared.createClient(source).load()
    made[0]!.reject()
    await vi.waitFor(() => expect(factory).toHaveBeenCalledTimes(2))
    expect(made[0]!.client.terminate).toHaveBeenCalled()
    made[1]!.resolve()
    await expect(loading).resolves.toBe(INFO)
  })

  it('an entry after a failed preload starts a fresh client', async () => {
    const { shared, factory, made } = setup()
    shared.preload(source)
    made[0]!.reject()
    await vi.waitFor(() => expect(made[0]!.client.terminate).toHaveBeenCalled())
    const loading = shared.createClient(source).load()
    expect(factory).toHaveBeenCalledTimes(2)
    made[1]!.resolve()
    await expect(loading).resolves.toBe(INFO)
  })

  it("a dashboard's own failed load is reported; Retry then starts a fresh client", async () => {
    const { shared, factory, made } = setup()
    const loading = shared.createClient(source).load()
    made[0]!.reject('HTTP 500')
    await expect(loading).rejects.toThrow('HTTP 500')
    expect(factory).toHaveBeenCalledOnce()

    const retry = shared.createClient(source).load()
    expect(factory).toHaveBeenCalledTimes(2)
    made[1]!.resolve()
    await expect(retry).resolves.toBe(INFO)
  })

  it('keeps one client per data source', () => {
    const { shared, factory } = setup()
    shared.preload(source)
    shared.preload({ baseUrl: '/data/', versioned: true })
    shared.preload({ baseUrl: 'https://bucket/', versioned: true })
    expect(factory).toHaveBeenCalledTimes(3)
  })

  it('preload never throws (e.g. no Worker support)', () => {
    const shared = createSharedClients(() => {
      throw new Error('Worker is not defined')
    })
    expect(() => shared.preload(source)).not.toThrow()
    expect(() => shared.createClient(source)).toThrow('Worker is not defined')
  })

  it('reset terminates every shared worker', () => {
    const { shared, made } = setup()
    shared.preload(source)
    shared.reset()
    expect(made[0]!.client.terminate).toHaveBeenCalled()
  })
})
