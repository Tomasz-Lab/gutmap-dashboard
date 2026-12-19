// Where the site reads its data from (issue #59, ADR 0008).

export interface DataSource {
  /** Directory or bucket prefix with the data files, always ending in `/`. */
  baseUrl: string
  /** `baseUrl` is a bucket prefix: read `current.json` first, then `<data_version>/…`. */
  versioned: boolean
}

export interface DataSourceEnv {
  /** `VITE_DATA_URL` at build time; empty or unset means the bundled data. */
  dataUrl?: string
  /** Vite's `BASE_URL` (the site's base path, e.g. `/gutmap-dashboard/`). */
  baseUrl: string
}

function withSlash(url: string): string {
  return url.endsWith('/') ? url : `${url}/`
}

/**
 * Bundled data by default (`<BASE_URL>data/manifest.json`). With `VITE_DATA_URL` set, the URL
 * is a bucket prefix (local moto S3, AWS S3 or CloudFront) holding `current.json`; a prefix
 * without `current.json` falls back to its `manifest.json`.
 */
export function resolveDataSource(
  env: DataSourceEnv = {
    dataUrl: import.meta.env.VITE_DATA_URL,
    baseUrl: import.meta.env.BASE_URL,
  },
): DataSource {
  const dataUrl = env.dataUrl?.trim()
  if (dataUrl) return { baseUrl: withSlash(dataUrl), versioned: true }
  return { baseUrl: `${withSlash(env.baseUrl)}data/`, versioned: false }
}
