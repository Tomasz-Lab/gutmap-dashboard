// `summary.json` (docs/data/output-schema.md): headline stats for the landing page. Fetched on
// the main thread without the worker's loader, so the landing does not pull hyparquet.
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

interface ManifestFiles {
  data_version?: string
  files?: { summary?: string }
}

async function getJson<T>(fetchFn: typeof fetch, url: string): Promise<T> {
  const res = await fetchFn(url)
  if (!res.ok) throw new Error(`failed to fetch ${url}: HTTP ${res.status}`)
  return (await res.json()) as T
}

/**
 * Reads the manifest the same way as the worker's loader (versioned: `current.json`, files in
 * `<prefix><data_version>/`, falling back to `manifest.json`), then the file it lists as
 * `summary`. Resolves to `null` when the build has no `summary.json` (older data).
 */
export async function fetchSummary(
  source: DataSource,
  fetchFn: typeof fetch = fetch.bind(globalThis),
): Promise<Summary | null> {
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
  const file = manifest.files?.summary
  if (!file) return null
  return getJson<Summary>(fetchFn, new URL(file, filesBase).href)
}
