import { useCallback, useEffect, useMemo, useRef } from 'react'
import { EChart, useChartTheme, type ECharts, type EChartEventHandlers } from '../charts'
import { Button } from '../layout/Button'
import { formatCount } from '../layout/format'
import { isMoved, type MapView } from './frame'
import { isFrameRegion } from './frameGeo'
import { useWorldGeometry } from './geometry'
import { MapFrame } from './MapFrame'
import {
  buildMapData,
  scaleCounts,
  toCountMap,
  unmappedCounts,
  type CountryCounts,
} from './mapData'
import { buildMapOption, useMapColors } from './mapOption'
import type { MapScale } from './scale'
import styles from './WorldMap.module.css'

export interface WorldMapProps {
  /** Sample count per ISO3 code. Codes without a shape (e.g. `unknown`) are ignored. */
  counts: CountryCounts
  /**
   * Size of the current selection; the tooltip shows each country's count as a share of it.
   * Map counts ignore the country filter, so pass the selection total without that filter
   * (the sum of `counts`) to keep shares ≤ 100%.
   */
  total: number
  /** Selected countries (ISO3); drawn with an accent outline. */
  selected: readonly string[]
  scale: MapScale
  /** Called with the ISO3 code of a clicked country. */
  onToggleCountry: (iso3: string) => void
  /** ISO3 → display name (e.g. from `countries.json`); falls back to Natural Earth names. */
  countryNames?: Readonly<Record<string, string>>
  /**
   * Zoom and centre. Controlled, so the figure's "Reset view" button (outside the lazy map
   * chunk) can reset it; data updates keep it.
   */
  view: MapView
  /** Called once the user's zoom or pan settles. */
  onViewChange: (view: MapView) => void
}

const OUTLINE_WIDTH = 2

interface RoamState {
  zoom?: number
  center?: number[]
}

/**
 * World choropleth of sample counts by country (ECharts map on Natural Earth 110m shapes, in
 * the Natural Earth I projection, framed like a figure). Props-driven: it does not read or
 * change filter state itself.
 */
export function WorldMap({
  counts,
  total,
  selected,
  scale,
  onToggleCountry,
  countryNames,
  view,
  onViewChange,
}: WorldMapProps) {
  const theme = useChartTheme()
  const geometry = useWorldGeometry()
  const colors = useMapColors()

  // While the user drags or zooms, ECharts owns the view; it is reported once roaming settles
  // and fed back into the option, which also lets the label rule use the zoom level.
  const settle = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(settle.current), [])
  // A reset from outside must not be overwritten by a roam that was still settling.
  useEffect(() => {
    if (!isMoved(view)) clearTimeout(settle.current)
  }, [view])

  const countMap = useMemo(() => toCountMap(counts), [counts])
  const ready = geometry.status === 'ready' ? geometry.geometry : null

  const nameOf = useCallback(
    (iso3: string) => countryNames?.[iso3] ?? ready?.names.get(iso3) ?? iso3,
    [countryNames, ready],
  )

  const option = useMemo(() => {
    if (!ready) return null
    const data = buildMapData({
      counts: countMap,
      selected,
      scale,
      areas: ready.areas,
      zoom: view.zoom,
      outline: { color: colors.accent, width: OUTLINE_WIDTH },
    })
    return buildMapOption({
      data,
      scale,
      theme,
      colors,
      nameOf,
      total,
      view,
      domainCounts: scaleCounts(countMap),
    })
  }, [ready, countMap, selected, scale, view, colors, theme, nameOf, total])

  const onEvents = useMemo<EChartEventHandlers>(
    () => ({
      click: (params) => {
        const name = (params as { name?: string }).name
        if (name && !isFrameRegion(name)) onToggleCountry(name)
      },
      georoam: (_params, chart: ECharts) => {
        clearTimeout(settle.current)
        settle.current = setTimeout(() => {
          const series = (chart.getOption() as { series?: RoamState[] }).series?.[0]
          onViewChange({ zoom: series?.zoom ?? 1, center: series?.center })
        }, 200)
      },
    }),
    [onToggleCountry, onViewChange],
  )

  const unmapped = useMemo(
    () => (ready ? unmappedCounts(countMap, ready.areas) : []),
    [ready, countMap],
  )

  const withSamples = useMemo(() => {
    let n = 0
    for (const [iso3, c] of countMap) if (c > 0 && iso3 !== 'unknown') n += 1
    return n
  }, [countMap])

  return (
    <div className={styles.root} data-testid="world-map">
      <MapFrame ticks={!isMoved(view)}>
        {geometry.status === 'loading' && (
          <div className={styles.state} role="status">
            Loading map…
          </div>
        )}
        {geometry.status === 'error' && (
          <div className={styles.state} role="alert">
            <span>The map could not be loaded.</span>
            <Button size="sm" onClick={geometry.retry}>
              Try again
            </Button>
          </div>
        )}
        {option && (
          <EChart
            option={option}
            onEvents={onEvents}
            height="100%"
            testId="world-map-chart"
            ariaLabel={`World map of sample counts by country, ${scale} colour scale; ${withSamples} ${
              withSamples === 1 ? 'country has' : 'countries have'
            } samples. Click a country to filter by it.`}
          />
        )}
      </MapFrame>
      {unmapped.length > 0 && (
        <p className={styles.note} data-testid="map-unmapped-note">
          Too small to draw at this map scale:{' '}
          {unmapped.map((c) => `${nameOf(c.iso3)} (${formatCount(c.count)})`).join(', ')}.
        </p>
      )}
    </div>
  )
}
