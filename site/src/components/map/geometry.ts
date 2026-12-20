import { useCallback, useEffect, useState } from 'react'
import { echarts } from '../charts'
import { frameFeatures } from './frameGeo'
import { geometryArea } from './labels'

/** Name the geometry is registered under with `echarts.registerMap`. */
export const WORLD_MAP_NAME = 'world-110m'

/** URL of the static asset (see public/geo/README.md), relative to the app's base path. */
export const GEOMETRY_URL = `${import.meta.env.BASE_URL}geo/countries-110m.json`

interface CountryFeature {
  type: 'Feature'
  properties: { iso3: string; name: string; cp?: [number, number] }
  geometry:
    | { type: 'Polygon'; coordinates: number[][][] }
    | { type: 'MultiPolygon'; coordinates: number[][][][] }
}

export interface CountryGeometry {
  type: 'FeatureCollection'
  features: CountryFeature[]
}

/** What the map needs from the geometry besides the shapes ECharts draws. */
export interface WorldGeometry {
  /** ISO3 → area in square degrees. */
  areas: Map<string, number>
  /** ISO3 → Natural Earth short name (fallback when the caller gives no names). */
  names: Map<string, string>
}

export function summariseGeometry(geo: CountryGeometry): WorldGeometry {
  const areas = new Map<string, number>()
  const names = new Map<string, string>()
  for (const f of geo.features) {
    areas.set(f.properties.iso3, geometryArea(f.geometry))
    names.set(f.properties.iso3, f.properties.name)
  }
  return { areas, names }
}

/** Not drawn: the map is cropped at LAT_MIN (−57°), as on the landing. */
export const DROPPED_REGIONS: readonly string[] = ['ATA']

/**
 * The geometry as registered with ECharts: the frame lines (outline and graticule) first, so
 * they lie under the countries, then every country except Antarctica.
 */
export function mapGeometry(countries: CountryGeometry) {
  return { type: countries.type, features: [...frameFeatures(), ...countries.features] }
}

/** The countries the map draws (Antarctica dropped). */
export function drawnCountries(geo: CountryGeometry): CountryGeometry {
  const features = geo.features.filter((f) => !DROPPED_REGIONS.includes(f.properties.iso3))
  return { ...geo, features }
}

let pending: Promise<WorldGeometry> | null = null

/** Fetches the geometry once, registers it with ECharts and caches the result. */
export function loadWorldGeometry(fetchImpl: typeof fetch = fetch): Promise<WorldGeometry> {
  pending ??= fetchImpl(GEOMETRY_URL)
    .then((res) => {
      if (!res.ok) throw new Error(`Map geometry failed to load (HTTP ${res.status})`)
      return res.json() as Promise<CountryGeometry>
    })
    .then((raw) => {
      const countries = drawnCountries(raw)
      // Our iso3 property becomes the region name via the series' `nameProperty`.
      echarts.registerMap(
        WORLD_MAP_NAME,
        mapGeometry(countries) as unknown as Parameters<typeof echarts.registerMap>[1],
      )
      // Areas and names cover the countries only, not the frame lines.
      return summariseGeometry(countries)
    })
    .catch((error: unknown) => {
      pending = null // allow a retry
      throw error
    })
  return pending
}

/**
 * Start downloading the country shapes before the map first renders (e.g. while the sample data
 * are still loading). Errors are left to `useWorldGeometry`, which shows them with a retry.
 */
export function prefetchWorldGeometry(): void {
  loadWorldGeometry().catch(() => undefined)
}

/** Test hook: forget the cached geometry. */
export function resetWorldGeometryCache() {
  pending = null
}

export type GeometryState =
  | { status: 'loading' }
  | { status: 'ready'; geometry: WorldGeometry }
  | { status: 'error'; error: Error }

/** Loads the world geometry lazily; `retry` starts again after an error. */
export function useWorldGeometry(): GeometryState & { retry: () => void } {
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<GeometryState>({ status: 'loading' })

  useEffect(() => {
    let active = true
    loadWorldGeometry().then(
      (geometry) => active && setState({ status: 'ready', geometry }),
      (error: unknown) =>
        active &&
        setState({
          status: 'error',
          error: error instanceof Error ? error : new Error(String(error)),
        }),
    )
    return () => {
      active = false
    }
  }, [attempt])

  const retry = useCallback(() => {
    setState({ status: 'loading' })
    setAttempt((n) => n + 1)
  }, [])
  return { ...state, retry }
}
