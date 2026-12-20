import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { EChart, useChartTheme, type ECharts, type EChartEventHandlers } from '../charts'
import { Button } from '../layout/Button'
import { formatCount } from '../layout/format'
import { loadWorldGeometry, useWorldGeometry } from './geometry'
import { buildMapData, toCountMap, unmappedCounts, type CountryCounts } from './mapData'
import { buildMapOption, useMapColors, type MapView } from './mapOption'
import { MapScaleToggle } from './MapScaleToggle'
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
  onScaleChange: (scale: MapScale) => void
  /** Called with the ISO3 code of a clicked country. */
  onToggleCountry: (iso3: string) => void
  /** ISO3 → display name (e.g. from `countries.json`); falls back to Natural Earth names. */
  countryNames?: Readonly<Record<string, string>>
  /** Render the log/linear switch inside the map; set false when it sits in the panel header. */
  showScaleToggle?: boolean
  /** Map height as a CSS length or pixels. */
  height?: number | string
}

/**
 * Start downloading the country shapes before the map first renders (e.g. while the sample data
 * are still loading). Errors are left to `useWorldGeometry`, which shows them with a retry.
 */
export function prefetchWorldGeometry(): void {
  loadWorldGeometry().catch(() => undefined)
}

const OUTLINE_WIDTH = 2.5
const DEFAULT_VIEW: MapView = { zoom: 1 }

interface RoamState {
  zoom?: number
  center?: number[]
}

/**
 * World choropleth of sample counts by country (ECharts map on Natural Earth 110m shapes).
 * Props-driven: it does not read or change filter state itself.
 */
export function WorldMap({
  counts,
  total,
  selected,
  scale,
  onScaleChange,
  onToggleCountry,
  countryNames,
  showScaleToggle = true,
  height = 420,
}: WorldMapProps) {
  const theme = useChartTheme()
  const geometry = useWorldGeometry()
  const colors = useMapColors()

  // The view (zoom/centre) is fed back into the option so data updates keep the user's view.
  // While the user drags or zooms, ECharts owns it; it is copied into state once roaming
  // settles, which also lets the label rule use the zoom level.
  const [view, setView] = useState<MapView>(DEFAULT_VIEW)
  const settle = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(settle.current), [])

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
    return buildMapOption({ data, scale, theme, colors, nameOf, total, view })
  }, [ready, countMap, selected, scale, view, colors, theme, nameOf, total])

  const onEvents = useMemo<EChartEventHandlers>(
    () => ({
      click: (params) => {
        const name = (params as { name?: string }).name
        if (name) onToggleCountry(name)
      },
      georoam: (_params, chart: ECharts) => {
        clearTimeout(settle.current)
        settle.current = setTimeout(() => {
          const series = (chart.getOption() as { series?: RoamState[] }).series?.[0]
          setView({ zoom: series?.zoom ?? 1, center: series?.center })
        }, 200)
      },
    }),
    [onToggleCountry],
  )

  const unmapped = useMemo(
    () => (ready ? unmappedCounts(countMap, ready.areas) : []),
    [ready, countMap],
  )

  const moved = view.zoom !== 1 || view.center !== undefined
  const resetView = () => {
    clearTimeout(settle.current)
    setView({ ...DEFAULT_VIEW }) // always a new object, so the option is rebuilt
  }

  const withSamples = useMemo(() => {
    let n = 0
    for (const [iso3, c] of countMap) if (c > 0 && iso3 !== 'unknown') n += 1
    return n
  }, [countMap])

  return (
    <div className={styles.root} data-testid="world-map">
      {geometry.status === 'loading' && (
        <div className={styles.state} style={{ height }} role="status">
          Loading map…
        </div>
      )}
      {geometry.status === 'error' && (
        <div className={styles.state} style={{ height }} role="alert">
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
          height={height}
          testId="world-map-chart"
          ariaLabel={`World map of sample counts by country, ${scale} colour scale; ${withSamples} ${
            withSamples === 1 ? 'country has' : 'countries have'
          } samples. Click a country to filter by it.`}
        />
      )}
      <div className={styles.toolbar}>
        {showScaleToggle && <MapScaleToggle scale={scale} onScaleChange={onScaleChange} />}
        <Button size="sm" variant="secondary" onClick={resetView} disabled={!moved}>
          Reset view
        </Button>
      </div>
      {unmapped.length > 0 && (
        <p className={styles.note} data-testid="map-unmapped-note">
          Too small to draw at this map scale:{' '}
          {unmapped.map((c) => `${nameOf(c.iso3)} (${formatCount(c.count)})`).join(', ')}.
        </p>
      )}
    </div>
  )
}
