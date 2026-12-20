import { lazy, Suspense, useCallback, useId, useMemo, useState } from 'react'
import { ChartSkeleton } from '../../components/charts/ChartSkeleton'
import { formatCount, Panel } from '../../components/layout'
import { DEFAULT_MAP_VIEW, isMoved, type MapView } from '../../components/map/frame'
import { MapFrame } from '../../components/map/MapFrame'
import { MapLegend } from '../../components/map/MapLegend'
import { scaleCounts, toCountMap } from '../../components/map/mapData'
import { MapScaleToggle } from '../../components/map/MapScaleToggle'
import type { MapScale } from '../../components/map/scale'
import { useDashboard } from '../../state'
import { CountryTable } from './CountryTable'
import { COUNTRY_FIELD, mapDisplay, selectedCountries, toggleCountry } from './countries'
import styles from './MapPanel.module.css'

// ECharts is loaded in its own chunk (keeps the main bundle small). The import starts when this
// module is evaluated, so the chunk and the country shapes download in parallel with the data,
// not after it.
const worldMapModule = import('../../components/map/WorldMap').then((m) => ({
  default: m.WorldMap,
}))
void import('../../components/map/geometry').then((m) => m.prefetchWorldGeometry())
const WorldMap = lazy(() => worldMapModule)

const NO_VALUES: readonly string[] = []

const skeleton = (
  <MapFrame>
    <ChartSkeleton height="100%" />
  </MapFrame>
)

/**
 * Fig. 1, the world map (ADR 0014): sample counts by country; clicking a country toggles the
 * country filter. With a country filter only the selected countries are coloured (`mapDisplay`). The legend, the controls, the table and the footnote live here, outside the
 * lazy map chunk, so they work while the map loads or when it fails.
 */
export function MapPanel() {
  const { results, columns, lookups, filters, setFieldFilter } = useDashboard()
  const [scale, setScale] = useState<MapScale>('log')
  const [view, setView] = useState<MapView>(DEFAULT_MAP_VIEW)
  const [tableOpen, setTableOpen] = useState(false)
  const tableId = useId()

  const values = columns[COUNTRY_FIELD]?.values ?? NO_VALUES
  const selected = useMemo(() => selectedCountries(filters), [filters])
  const data = useMemo(
    () =>
      results ? mapDisplay(results.map, results.counts[COUNTRY_FIELD], values, selected) : null,
    [results, values, selected],
  )
  const domain = useMemo(() => (data ? scaleCounts(toCountMap(data.counts)) : []), [data])
  const names = useMemo(
    () => Object.fromEntries((lookups?.countries ?? []).map((c) => [c.iso3, c.name])),
    [lookups],
  )
  const onToggleCountry = useCallback(
    (iso3: string) => {
      const next = toggleCountry(selected, iso3, values)
      if (next !== undefined) setFieldFilter(COUNTRY_FIELD, next)
    },
    [selected, values, setFieldFilter],
  )

  return (
    <Panel
      variant="figure"
      figureLabel="Fig. 1"
      title="Samples by country"
      subtitle="in the current selection. Click a country to add it as a filter."
      testId="panel-map"
    >
      {data ? (
        <Suspense fallback={skeleton}>
          <WorldMap
            counts={data.counts}
            addable={data.addable}
            total={data.total}
            selected={selected}
            scale={scale}
            onToggleCountry={onToggleCountry}
            countryNames={names}
            view={view}
            onViewChange={setView}
          />
        </Suspense>
      ) : (
        skeleton
      )}
      {/* Outside Suspense: shown as soon as results arrive, without waiting for the map chunk. */}
      <div className={styles.figFoot}>
        {data ? <MapLegend counts={domain} scale={scale} unknown={data.unknown} /> : <div />}
        <div className={styles.controls}>
          <MapScaleToggle scale={scale} onScaleChange={setScale} />
          <button
            type="button"
            className={styles.control}
            onClick={() => setView({ ...DEFAULT_MAP_VIEW })}
            disabled={!isMoved(view)}
          >
            Reset view
          </button>
          <button
            type="button"
            className={styles.control}
            aria-expanded={tableOpen}
            aria-controls={tableId}
            onClick={() => setTableOpen((open) => !open)}
            disabled={!data}
          >
            View as table
          </button>
        </div>
      </div>
      {data && (
        <CountryTable
          id={tableId}
          open={tableOpen}
          counts={data.counts}
          addable={data.addable}
          total={data.total}
          names={names}
          selected={selected}
        />
      )}
      <p className={styles.foot}>
        {data?.addable && (
          <span data-testid="map-selected-note">
            Showing the selected countries; click another country to add it.{' '}
          </span>
        )}
        Natural Earth I projection; Antarctica is not drawn.{' '}
        {data && data.unknown > 0 && (
          <span data-testid="map-unknown-note">
            {formatCount(data.unknown)} {data.unknown === 1 ? 'sample' : 'samples'} with unknown
            country {data.unknown === 1 ? 'is' : 'are'} counted but not mapped.{' '}
          </span>
        )}
        Original studies are credited by BioProject and PMID.
      </p>
    </Panel>
  )
}
