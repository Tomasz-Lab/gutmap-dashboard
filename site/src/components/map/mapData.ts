import { shouldLabel } from './labels'
import { toScaleValue, type MapScale } from './scale'

/** Sample counts by ISO3 code, as a `Map` or a plain object. */
export type CountryCounts = Map<string, number> | Record<string, number>

/** One map region as ECharts data: `name` is the ISO3 code (series `nameProperty: 'iso3'`). */
export interface MapDatum {
  name: string
  /** Colour-scale value (log10 or linear count); `NaN` keeps the region out of the scale. */
  value: number
  count: number
  selected: boolean
  /**
   * Not in an active country filter: drawn as plain "no samples" land, not labelled; `count` is
   * what adding the country would give (tooltip only).
   */
  addable?: boolean
  label: { show: boolean }
  itemStyle?: { borderColor: string; borderWidth: number }
}

export function toCountMap(counts: CountryCounts): Map<string, number> {
  return counts instanceof Map ? counts : new Map(Object.entries(counts))
}

export interface MapDataInput {
  counts: Map<string, number>
  selected: readonly string[]
  scale: MapScale
  /** ISO3 → area in square degrees, for every region in the geometry. */
  areas: ReadonlyMap<string, number>
  zoom?: number
  outline: { color: string; width: number }
  /**
   * With a country filter: the other countries' counts under the other filters (`mapDisplay`).
   * They get a datum so they stay hoverable, but no colour and no label.
   */
  addable?: ReadonlyMap<string, number> | null
}

/**
 * Data items for the map series. Only codes with a shape are included (others, e.g. `unknown`
 * or tiny countries missing from 110m, cannot be drawn). Countries with 0 samples are left out
 * so they keep the plain "empty" colour, unless they are selected and need an outline.
 * `addable` countries are added after them, also on the "empty" colour, for the tooltip.
 */
export function buildMapData({
  counts,
  selected,
  scale,
  areas,
  zoom = 1,
  outline,
  addable,
}: MapDataInput): MapDatum[] {
  const selectedSet = new Set(selected)
  let mapTotal = 0
  for (const [iso3, count] of counts) if (areas.has(iso3) && count > 0) mapTotal += count

  const codes = new Set<string>(selectedSet)
  for (const [iso3, count] of counts) if (count > 0) codes.add(iso3)

  const data: MapDatum[] = []
  for (const iso3 of codes) {
    const area = areas.get(iso3)
    if (area === undefined) continue
    const count = Math.max(0, counts.get(iso3) ?? 0)
    const isSelected = selectedSet.has(iso3)
    data.push({
      name: iso3,
      value: count > 0 ? toScaleValue(count, scale) : NaN,
      count,
      selected: isSelected,
      label: { show: shouldLabel(count, area, mapTotal, zoom) },
      ...(isSelected && { itemStyle: { borderColor: outline.color, borderWidth: outline.width } }),
    })
  }
  for (const [iso3, count] of addable ?? []) {
    if (codes.has(iso3) || count <= 0 || !areas.has(iso3)) continue
    data.push({
      name: iso3,
      value: NaN,
      count,
      selected: false,
      addable: true,
      label: { show: false },
    })
  }
  // Largest counts first, so overlap hiding keeps the most important labels.
  return data.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
}

/** Share of the selection, as shown in the tooltip (e.g. `12.3%`, `<0.1%`). */
export function formatShare(count: number, total: number): string {
  if (total <= 0) return '\u2013'
  if (count <= 0) return '0%'
  const pct = (count / total) * 100
  if (pct > 0 && pct < 0.1) return '<0.1%'
  return `${pct.toFixed(pct >= 10 ? 0 : 1)}%`
}

/**
 * Countries with samples but no shape in the geometry (small territories such as Singapore or
 * Malta are missing from the 110m shapes), largest first. `unknown` is left out.
 */
export function unmappedCounts(
  counts: Map<string, number>,
  areas: ReadonlyMap<string, number>,
): { iso3: string; count: number }[] {
  const out: { iso3: string; count: number }[] = []
  for (const [iso3, count] of counts) {
    if (count > 0 && iso3 !== 'unknown' && !areas.has(iso3)) out.push({ iso3, count })
  }
  return out.sort((a, b) => b.count - a.count || a.iso3.localeCompare(b.iso3))
}

/**
 * Counts the colour scale spans: every country with a known code, drawn or not, so the map and
 * its legend (which cannot see the shapes) agree on the domain.
 */
export function scaleCounts(counts: Map<string, number>): number[] {
  const out: number[] = []
  for (const [iso3, count] of counts) if (iso3 !== 'unknown') out.push(count)
  return out
}
