// `summary.json` and `landing.json` (docs/data/output-schema.md): the landing's own data.
// Fetched on the main thread without the worker's loader, so the landing does not pull hyparquet.
import type { DataSource } from '../../state/dataSource'

export interface CountrySummary {
  iso3: string
  name: string
  continent: string
  samples: number
  studies: number
}

export interface Summary {
  schema_version: number
  data_version: string
  source: 'synthetic' | 'real'
  samples: number
  studies: number
  countries: number
  continents: number
  per_country: CountrySummary[]
  unknown_country_samples: number
}

/** `landing.json` → `studies[]` (docs/data/output-schema.md). */
export interface StudyRecord {
  accession: string
  dataset: string | null
  pmid: string | null
  pub_year: number | null
  samples: number
  bases: number
  /** Samples per `LandingData.health_groups` entry. */
  health: number[]
  /** `[iso3, samples, health counts]` per known country, largest first. */
  countries: [string, number, number[]][]
  unknown_country_samples: number
}

/** `landing.json`: studies and a capped set of sample points for the atlas (ADR 0011). */
export interface LandingData {
  schema_version: number
  data_version: string
  source: 'synthetic' | 'real'
  samples: number
  bases: number
  bases_unknown_samples: number
  unknown_study_samples: number
  health_groups: string[]
  sex_values: string[]
  studies: StudyRecord[]
  points: {
    cap: number
    count: number
    isos: string[]
    health_labels: string[]
    run: string[]
    study: number[]
    country: number[]
    health: number[]
    label: number[]
    sex: number[]
    age: (number | null)[]
  }
}

type ListedFile = 'summary' | 'landing'

interface ManifestFiles {
  data_version?: string
  files?: Partial<Record<ListedFile, string>>
}

async function getJson<T>(fetchFn: typeof fetch, url: string): Promise<T> {
  const res = await fetchFn(url)
  if (!res.ok) throw new Error(`failed to fetch ${url}: HTTP ${res.status}`)
  return (await res.json()) as T
}

/**
 * Reads the manifest the same way as the worker's loader (versioned: `current.json`, files in
 * `<prefix><data_version>/`, falling back to `manifest.json`). Returns the manifest's file
 * list and the base URL the files resolve against.
 */
async function readManifest(source: DataSource, fetchFn: typeof fetch) {
  const base = new URL(source.baseUrl, window.location.href).href
  let manifest: ManifestFiles | null = null
  let filesBase = base
  if (source.versioned) {
    const currentUrl = new URL('current.json', base).href
    const res = await fetchFn(currentUrl)
    if (res.ok) {
      manifest = (await res.json()) as ManifestFiles
      if (!manifest.data_version) throw new Error(`${currentUrl} has no data_version`)
      filesBase = new URL(`${encodeURIComponent(manifest.data_version)}/`, base).href
    } else if (res.status !== 403 && res.status !== 404) {
      throw new Error(`failed to fetch ${currentUrl}: HTTP ${res.status}`)
    }
  }
  manifest ??= await getJson<ManifestFiles>(fetchFn, new URL('manifest.json', base).href)
  return { files: manifest.files ?? {}, filesBase }
}

export interface LandingContent {
  /** `null` when the build has no `summary.json` (older data). */
  summary: Summary | null
  /** `null` when the build has no `landing.json` or it could not be read (no atlas). */
  landing: LandingData | null
}

/**
 * The landing's own data: `summary.json` and `landing.json`, both listed in the manifest
 * (read once). A missing or unreadable `landing.json` only disables the atlas figure.
 */
export async function fetchLandingContent(
  source: DataSource,
  fetchFn: typeof fetch = fetch.bind(globalThis),
): Promise<LandingContent> {
  const { files, filesBase } = await readManifest(source, fetchFn)
  const get = <T>(key: ListedFile): Promise<T | null> => {
    const file = files[key]
    return file ? getJson<T>(fetchFn, new URL(file, filesBase).href) : Promise.resolve(null)
  }
  const [summary, landing] = await Promise.all([
    get<Summary>('summary'),
    get<LandingData>('landing').catch((err: unknown) => {
      console.warn('gutMAP landing: landing.json not available', err)
      return null
    }),
  ])
  return { summary, landing }
}

/** `summary.json` only (resolves to `null` for a build without it). */
export async function fetchSummary(
  source: DataSource,
  fetchFn: typeof fetch = fetch.bind(globalThis),
): Promise<Summary | null> {
  const { files, filesBase } = await readManifest(source, fetchFn)
  return files.summary ? getJson<Summary>(fetchFn, new URL(files.summary, filesBase).href) : null
}
