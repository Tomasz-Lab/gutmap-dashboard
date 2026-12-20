// One engine client (Web Worker) per data source, shared by the landing's background preload
// and every dashboard entry (#105). See docs/architecture.md ("Landing preload").
import type { DatasetInfo } from '../worker/protocol'
import type { LoadProgress } from '../worker/loader'
import { createEngineClient, type EngineClient } from '../worker/client'
import type { DataSource } from './dataSource'

type ProgressListener = (progress: LoadProgress) => void

/** One real client and its single load. */
interface Entry {
  client: EngineClient
  /** The one `load()` of this client; settled once. */
  loading: Promise<DatasetInfo>
  /** Latest progress, replayed to a dashboard that attaches mid-load. */
  progress: LoadProgress | null
  listeners: Set<ProgressListener>
  /** Started by the landing's preload (a failure then falls back to a fresh load on entry). */
  preloaded: boolean
}

export interface SharedClients {
  /**
   * Starts loading `source` in the background unless a load is already running or done.
   * Never throws; a failed preload is forgotten, so the dashboard loads normally on entry.
   */
  preload(source: DataSource): void
  /**
   * `DashboardProvider` factory: a handle on the shared client. Its `load()` reuses the
   * running or finished load, and its `terminate()` only detaches (the worker stays alive
   * for the next entry, e.g. back/forward or StrictMode's remount).
   */
  createClient(source: DataSource): EngineClient
  /** Terminates every shared worker (tests). */
  reset(): void
}

const key = (source: DataSource) => `${source.versioned ? 'v' : 'b'}:${source.baseUrl}`

const defaultFactory = (source: DataSource): EngineClient =>
  createEngineClient(source.baseUrl, { versioned: source.versioned })

export function createSharedClients(
  factory: (source: DataSource) => EngineClient = defaultFactory,
): SharedClients {
  const entries = new Map<string, Entry>()

  function start(source: DataSource, preloaded: boolean): Entry {
    const k = key(source)
    const existing = entries.get(k)
    if (existing) return existing
    const client = factory(source)
    const entry = { client, progress: null, listeners: new Set(), preloaded } as Omit<
      Entry,
      'loading'
    > as Entry
    entry.loading = client
      .load((progress) => {
        entry.progress = progress
        for (const listener of entry.listeners) listener(progress)
      })
      .catch((err: unknown) => {
        // Forget the failed client, so the next entry (or Retry) starts a fresh one.
        if (entries.get(k) === entry) entries.delete(k)
        client.terminate()
        throw err
      })
    // Callers see the rejection through their own `load()`; never report it as unhandled.
    entry.loading.catch(() => {})
    entries.set(k, entry)
    return entry
  }

  function attach(entry: Entry, onProgress?: ProgressListener): Promise<DatasetInfo> {
    if (!onProgress) return entry.loading
    if (entry.progress) onProgress(entry.progress)
    entry.listeners.add(onProgress)
    const detach = () => entry.listeners.delete(onProgress)
    return entry.loading.then(
      (info) => {
        detach()
        return info
      },
      (err: unknown) => {
        detach()
        throw err
      },
    )
  }

  return {
    preload(source) {
      try {
        start(source, true)
      } catch {
        // No worker support etc.: the dashboard reports the error on entry.
      }
    },

    createClient(source) {
      let entry = start(source, false)
      let detached = false
      let progressListener: ProgressListener | undefined
      const handle: EngineClient = {
        load(onProgress) {
          progressListener = onProgress
          const first = entry
          return attach(first, onProgress).catch((err: unknown) => {
            // A failed background preload falls back once to a normal load.
            if (!first.preloaded || detached) throw err
            entry = start(source, false)
            return attach(entry, progressListener)
          })
        },
        setFilters: (filters, options) => entry.client.setFilters(filters, options),
        terminate() {
          detached = true
          if (progressListener) entry.listeners.delete(progressListener)
        },
      }
      if (entry.client.getRows) handle.getRows = (request) => entry.client.getRows!(request)
      if (entry.client.exportSelection) {
        handle.exportSelection = (request) => entry.client.exportSelection!(request)
      }
      return handle
    },

    reset() {
      for (const entry of entries.values()) entry.client.terminate()
      entries.clear()
    },
  }
}

/** The app-wide instance: the landing preloads into it, `Root` hands it to the dashboard. */
export const sharedClients = createSharedClients()
