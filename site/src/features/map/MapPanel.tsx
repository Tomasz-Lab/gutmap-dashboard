import { lazy, Suspense, useCallback, useMemo, useState } from 'react'
import { ChartSkeleton } from '../../components/charts/ChartSkeleton'
import { formatCount, Panel } from '../../components/layout'
import { MapScaleToggle } from '../../components/map/MapScaleToggle'
import type { MapScale } from '../../components/map/scale'
import { useDashboard } from '../../state'
import { CountryTable } from './CountryTable'
import { COUNTRY_FIELD, mapCounts, selectedCountries, toggleCountry } from './countries'
import styles from './MapPanel.module.css'

// ECharts is loaded in its own chunk (keeps the main bundle small). The import starts when this
// module is evaluated, so the chunk and the country shapes download in parallel with the data,
// not after it.
const worldMapModule = import('../../components/map/WorldMap').then((m) => ({
  default: m.WorldMap,
}))
void import('../../components/map/geometry').then((m) => m.prefetchWorldGeometry())
const WorldMap = lazy(() => worldMapModule)

const MAP_HEIGHT = 420
const NO_VALUES: readonly string[] = []

/** World map panel: sample counts by country; clicking a country toggles the country filter. */
export function MapPanel() {
  const { results, columns, lookups, filters, setFieldFilter } = useDashboard()
  const [scale, setScale] = useState<MapScale>('log')

  const values = columns[COUNTRY_FIELD]?.values ?? NO_VALUES
  const data = useMemo(() => (results ? mapCounts(results.map, values) : null), [results, values])
  const selected = useMemo(() => selectedCountries(filters), [filters])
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
      title="Samples by country"
      subtitle="Sample count per country; click a country to filter by it"
      actions={<MapScaleToggle scale={scale} onScaleChange={setScale} />}
      testId="panel-map"
    >
      {data ? (
        <Suspense fallback={<ChartSkeleton height={`${MAP_HEIGHT}px`} />}>
          <WorldMap
            counts={data.counts}
            total={data.total}
            selected={selected}
            scale={scale}
            onScaleChange={setScale}
            onToggleCountry={onToggleCountry}
            countryNames={names}
            showScaleToggle={false}
            height={MAP_HEIGHT}
          />
        </Suspense>
      ) : (
        <ChartSkeleton height={`${MAP_HEIGHT}px`} />
      )}
      {/* Outside Suspense: shown as soon as results arrive, without waiting for the map chunk. */}
      {data && data.unknown > 0 && (
        <p className={styles.note} data-testid="map-unknown-note">
          {formatCount(data.unknown)} {data.unknown === 1 ? 'sample' : 'samples'} with unknown
          country {data.unknown === 1 ? 'is' : 'are'} not shown on the map.
        </p>
      )}
      {data && (
        <CountryTable counts={data.counts} total={data.total} names={names} selected={selected} />
      )}
    </Panel>
  )
}
