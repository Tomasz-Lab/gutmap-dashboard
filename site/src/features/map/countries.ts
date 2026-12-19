// Pure helpers between engine results / filter state and the world map (no React).
import { UNKNOWN, type FieldFilter, type FilterState } from '../../engine'

/** Field the map aggregates and filters on (shared with the country filter in the sidebar). */
export const COUNTRY_FIELD = 'country_iso3'

export interface MapCounts {
  /** Samples per ISO3 code (codes with 0 samples left out; `unknown` included). */
  counts: Record<string, number>
  /** Sum of all map counts: the selection without the country filters (tooltip share base). */
  total: number
  /** Samples whose country is unknown (not drawn). */
  unknown: number
}

/** Turns `results.map` (rows per dictionary code) into counts by ISO3 code. */
export function mapCounts(map: ArrayLike<number>, values: readonly string[]): MapCounts {
  const counts: Record<string, number> = {}
  let total = 0
  for (let code = 0; code < map.length; code++) {
    const n = map[code] ?? 0
    const iso3 = values[code]
    if (n === 0 || iso3 == null) continue
    counts[iso3] = (counts[iso3] ?? 0) + n
    total += n
  }
  return { counts, total, unknown: counts[UNKNOWN] ?? 0 }
}

/** ISO3 codes in the country filter (empty when there is none). */
export function selectedCountries(filters: FilterState): string[] {
  const filter = filters[COUNTRY_FIELD]
  return filter?.kind === 'set' ? filter.values : []
}

/**
 * The country filter after toggling `iso3`: removed if selected, otherwise added. Codes that are
 * not in the column's dictionary (shapes with no samples at all, or non-ISO shapes) are ignored
 * and give `undefined` (no change). An empty set gives `null` (clear the filter).
 */
export function toggleCountry(
  selected: readonly string[],
  iso3: string,
  values: readonly string[],
): FieldFilter | null | undefined {
  if (selected.includes(iso3)) {
    const rest = selected.filter((c) => c !== iso3)
    return rest.length > 0 ? { kind: 'set', values: rest } : null
  }
  if (iso3 === UNKNOWN || !values.includes(iso3)) return undefined
  return { kind: 'set', values: [...selected, iso3] }
}
