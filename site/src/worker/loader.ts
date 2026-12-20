// Data loading behind a small interface (ADR 0004), so the Parquet + hyparquet path can later
// be swapped (e.g. for DuckDB-WASM or Arrow) without touching the engine, worker or UI.
import { parquetMetadata, parquetRead, type Compressors } from 'hyparquet'
import { buildColumn, CONTRACT_COLUMN_KINDS, createDataset, FLOAT64_COLUMNS } from '../engine'
import type { ColumnKind, Dataset } from '../engine'

/** `manifest.json` (docs/data/output-schema.md). File paths are relative to the manifest. */
export interface Manifest {
  schema_version: number
  data_version: string
  source: 'synthetic' | 'real'
  created_at: string
  row_count: number
  files: {
    samples: string
    countries?: string
    health?: string
    columns?: string
    /** `summary.json`, read by the landing page (not by the worker). */
    summary?: string
  }
}

export interface Country {
  iso3: string
  name: string
  continent: string
}

export interface HealthVocabulary {
  groups: { id: string; label: string }[]
  labels: { label: string; group: string }[]
}

/** One entry of `columns.json`. */
export interface ColumnMeta {
  name: string
  label: string
  kind: ColumnKind
  group: string
  unit?: string
  filter: 'checkbox' | 'multiselect' | 'range' | 'none'
  default_visible: boolean
}

export interface LoadedData {
  manifest: Manifest
  dataset: Dataset
  countries: Country[]
  health: HealthVocabulary
  /** `null` when the build has no `columns.json`. */
  columns: ColumnMeta[] | null
}

export interface LoadProgress {
  stage: 'manifest' | 'samples' | 'lookups' | 'parse'
  /** Bytes received so far (download stages) or 0/1 (other stages). */
  loaded: number
  /** Total bytes when known (`Content-Length`), else null. */
  total: number | null
}

/** Anything that can produce a dataset plus lookups. */
export interface DataLoader {
  load(onProgress?: (progress: LoadProgress) => void): Promise<LoadedData>
}

export interface ParquetLoaderOptions {
  /** Absolute URL of the directory holding `manifest.json` (trailing slash optional). */
  baseUrl: string
  /**
   * `baseUrl` is a bucket prefix (ADR 0008): read `current.json` there and load the files it
   * lists from `<baseUrl><data_version>/`. Falls back to `manifest.json` in `baseUrl` when there
   * is no `current.json` (HTTP 403/404).
   */
  versioned?: boolean
  fetch?: typeof fetch
  /**
   * Extra Parquet decompressors (hyparquet handles SNAPPY and UNCOMPRESSED only).
   * A zstd file needs e.g. `hyparquet-compressors`.
   */
  compressors?: Compressors
}

const EMPTY_HEALTH: HealthVocabulary = { groups: [], labels: [] }

function withSlash(url: string): string {
  return url.endsWith('/') ? url : `${url}/`
}

/** Fetch a URL into an ArrayBuffer, reporting byte progress. */
export async function fetchBytes(
  fetchFn: typeof fetch,
  url: string,
  onProgress?: (loaded: number, total: number | null) => void,
): Promise<ArrayBuffer> {
  return readBody(await fetchOrExplain(fetchFn, url), url, onProgress)
}

/**
 * `fetch` that turns the bare `TypeError: Failed to fetch` (offline, DNS, blocked by CORS) into
 * a message that names the URL; it crosses the worker boundary as plain text.
 */
async function fetchOrExplain(fetchFn: typeof fetch, url: string): Promise<Response> {
  try {
    return await fetchFn(url)
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err)
    throw new Error(
      `could not reach ${url} (${reason}). Check the network connection and that the data ` +
        `server allows cross-origin requests (CORS) from this site.`,
    )
  }
}

async function readBody(
  res: Response,
  url: string,
  onProgress?: (loaded: number, total: number | null) => void,
): Promise<ArrayBuffer> {
  if (!res.ok) throw new Error(`failed to fetch ${url}: HTTP ${res.status}`)
  const header = Number(res.headers.get('content-length'))
  const total = Number.isFinite(header) && header > 0 ? header : null
  if (!res.body) {
    const buf = await res.arrayBuffer()
    onProgress?.(buf.byteLength, total)
    return buf
  }
  const reader = res.body.getReader()
  const chunks: Uint8Array[] = []
  let loaded = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value)
    loaded += value.byteLength
    onProgress?.(loaded, total)
  }
  const out = new Uint8Array(loaded)
  let offset = 0
  for (const c of chunks) {
    out.set(c, offset)
    offset += c.byteLength
  }
  return out.buffer
}

function decodeJson<T>(bytes: ArrayBuffer): T {
  return JSON.parse(new TextDecoder().decode(bytes)) as T
}

async function fetchJson<T>(fetchFn: typeof fetch, url: string): Promise<T> {
  return decodeJson<T>(await fetchBytes(fetchFn, url))
}

/**
 * Find the manifest. Plain mode: `<base>manifest.json`, files relative to it. Versioned mode:
 * `<base>current.json` (a copy of the live version's manifest), files relative to
 * `<base><data_version>/`; without `current.json` (403/404) fall back to plain mode.
 */
async function fetchManifest(
  fetchFn: typeof fetch,
  base: string,
  versioned: boolean,
): Promise<{ manifest: Manifest; filesBase: string }> {
  if (versioned) {
    const currentUrl = new URL('current.json', base).href
    const res = await fetchOrExplain(fetchFn, currentUrl)
    if (res.ok) {
      const manifest = decodeJson<Manifest>(await readBody(res, currentUrl))
      if (!manifest.data_version) throw new Error(`${currentUrl} has no data_version`)
      const filesBase = new URL(`${encodeURIComponent(manifest.data_version)}/`, base).href
      return { manifest, filesBase }
    }
    if (res.status !== 403 && res.status !== 404) {
      throw new Error(`failed to fetch ${currentUrl}: HTTP ${res.status}`)
    }
  }
  const manifestUrl = new URL('manifest.json', base).href
  return { manifest: await fetchJson<Manifest>(fetchFn, manifestUrl), filesBase: manifestUrl }
}

/**
 * Parse `samples.parquet` into the engine's column model. Kinds come from `kinds` (from
 * `columns.json` or the contract); unlisted columns are inferred: strings → text, else num.
 */
export async function parseSamples(
  buffer: ArrayBuffer,
  kinds: Readonly<Record<string, ColumnKind>> = CONTRACT_COLUMN_KINDS,
  compressors?: Compressors,
): Promise<Dataset> {
  const metadata = parquetMetadata(buffer)
  const rowCount = Number(metadata.num_rows)
  // Flat schema: the root element is followed by one leaf per column.
  const leaves = metadata.schema.slice(1)
  const raw = new Map<string, unknown[]>()
  for (const el of leaves) raw.set(el.name, new Array<unknown>(rowCount))

  await parquetRead({
    file: buffer,
    metadata,
    compressors,
    onChunk: ({ columnName, columnData, rowStart }) => {
      const target = raw.get(columnName)
      if (!target) return
      for (let i = 0; i < columnData.length; i++) target[rowStart + i] = columnData[i]
    },
  })

  const columns = leaves.map((el) => {
    const isString = el.type === 'BYTE_ARRAY' || el.type === 'FIXED_LEN_BYTE_ARRAY'
    const kind = kinds[el.name] ?? (isString ? 'text' : 'num')
    const float64 = el.type === 'INT64' || el.type === 'DOUBLE' || FLOAT64_COLUMNS.has(el.name)
    return buildColumn(el.name, kind, raw.get(el.name)!, float64)
  })
  return createDataset(columns)
}

/** Loader for the static data contract: manifest → samples.parquet + JSON lookups. */
export function createParquetLoader(options: ParquetLoaderOptions): DataLoader {
  const fetchFn = options.fetch ?? fetch.bind(globalThis)
  const base = withSlash(options.baseUrl)

  return {
    async load(onProgress) {
      onProgress?.({ stage: 'manifest', loaded: 0, total: null })
      const { manifest, filesBase } = await fetchManifest(fetchFn, base, !!options.versioned)
      const resolve = (path: string) => new URL(path, filesBase).href
      const { files } = manifest

      const samplesPromise = fetchBytes(fetchFn, resolve(files.samples), (loaded, total) =>
        onProgress?.({ stage: 'samples', loaded, total }),
      )
      const lookupsPromise = Promise.all([
        files.countries ? fetchJson<Country[]>(fetchFn, resolve(files.countries)) : [],
        files.health ? fetchJson<HealthVocabulary>(fetchFn, resolve(files.health)) : EMPTY_HEALTH,
        files.columns ? fetchJson<ColumnMeta[]>(fetchFn, resolve(files.columns)) : null,
      ])
      const [samples, [countries, health, columns]] = await Promise.all([
        samplesPromise,
        lookupsPromise,
      ])
      onProgress?.({ stage: 'lookups', loaded: 1, total: 1 })

      onProgress?.({ stage: 'parse', loaded: 0, total: 1 })
      const kinds: Record<string, ColumnKind> = { ...CONTRACT_COLUMN_KINDS }
      for (const c of columns ?? []) kinds[c.name] = c.kind
      const dataset = await parseSamples(samples, kinds, options.compressors)
      onProgress?.({ stage: 'parse', loaded: 1, total: 1 })
      if (dataset.rowCount !== manifest.row_count) {
        throw new Error(
          `samples.parquet has ${dataset.rowCount} rows, manifest says ${manifest.row_count}`,
        )
      }
      return { manifest, dataset, countries, health, columns }
    },
  }
}
