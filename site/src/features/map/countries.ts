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

export interface MapDisplay {
  /**
   * Samples per ISO3 code for the countries drawn on the colour ramp (and labelled). Without a
   * country filter: every country, counted under the other filters (`results.map`). With one:
   * only the selected countries, counted under all filters (`results.counts`), so they match
   * the counters.
   */
  counts: Record<string, number>
  /**
   * With a country filter: the other known countries with samples under the other filters, i.e.
   * what clicking them would add. Drawn as plain "no samples" land. `null` without a filter.
   */
  addable: Record<string, number> | null
  /** Base of the tooltip and table shares: the sum of `counts` plus `unknown`. */
  total: number
  /** Samples with unknown country on the same basis as `counts` (not drawn). */
  unknown: number
}

/**
 * What the map shows (owner feedback, #159): without a country filter every country is
 * coloured by its count under the other filters; with one only the selected countries are, and
 * the others stay hoverable with the count they would add. Map, legend and table all read this,
 * so they agree on the colour domain and the counts.
 *
 * @param map rows per country code under every filter except the country filter (`results.map`)
 * @param selection rows per country code under all filters (`results.counts.country_iso3`)
 */
export function mapDisplay(
  map: ArrayLike<number>,
  selection: ArrayLike<number> | undefined,
  values: readonly string[],
  selected: readonly string[],
): MapDisplay {
  const all = mapCounts(map, values)
  if (selected.length === 0) return { ...all, addable: null }
  const inFilter = new Set(selected)
  const counts: Record<string, number> = {}
  const addable: Record<string, number> = {}
  let total = 0
  let unknown = 0
  for (let code = 0; code < values.length; code++) {
    const iso3 = values[code]!
    // Without per-selection counts (older worker), the map count is exact for a set filter.
    const n = selection ? (selection[code] ?? 0) : inFilter.has(iso3) ? (map[code] ?? 0) : 0
    if (iso3 === UNKNOWN) unknown = n
    else if (inFilter.has(iso3)) {
      if (n > 0) counts[iso3] = n
    } else {
      const other = map[code] ?? 0
      if (other > 0) addable[iso3] = other
    }
    total += n
  }
  return { counts, addable, total, unknown }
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
