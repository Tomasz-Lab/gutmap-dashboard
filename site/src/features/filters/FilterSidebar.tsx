import { useMemo, type ReactNode } from 'react'
import { CheckboxFacet, MultiSelect, RangeFilter } from '../../components/filters'
import type { RangeChange, RangeScale } from '../../components/filters'
import { FilterPanel } from '../../components/layout'
import type { FieldFilter } from '../../engine'
import { useDashboard, useUrlFilterSync } from '../../state'
import { ActiveFilterChips } from './ActiveFilterChips'
import {
  activeChips,
  checkboxOptions,
  chipLabels,
  countryOptions,
  FILTER_FIELDS,
  healthOptions,
  studyNames,
  studyOptions,
  toRangeHistogram,
} from './model'
import styles from './FilterSidebar.module.css'

/**
 * Left filter panel (spec "Filter panel"): live counter, active-filter chips, Reset all and
 * one widget per filter. Option counts are the engine's facets, i.e. what each option would
 * give under the other filters. The filters are mirrored in the URL (`useUrlFilterSync`).
 *
 * Continent → country is one `country_iso3` set filter: ticking a continent ticks all of its
 * countries (no separate `continent` filter), the same field the map toggles on click. With
 * it, the map colours only the selected countries and offers the others to add (#159).
 *
 * Not shown yet (spec rows without data, backlog #36): "MAGs per sample" (range) and
 * "Data available" (taxonomy / genes / MAGs checkboxes). Add them here once the columns exist.
 */
export function FilterSidebar() {
  useUrlFilterSync()
  const {
    results,
    datasetInfo,
    columns,
    lookups,
    filters,
    hasActiveFilters,
    resetFilters,
    setFieldFilter,
  } = useDashboard()

  const labels = useMemo(() => chipLabels(lookups, columns.dataset), [lookups, columns])
  const chips = useMemo(() => activeChips(filters, labels), [filters, labels])
  const names = useMemo(() => studyNames(columns.dataset), [columns])

  const facets = results?.facets ?? {}
  const loaded = datasetInfo !== null

  const setValues = (field: string) => (values: string[]) =>
    setFieldFilter(field, values.length > 0 ? { kind: 'set', values } : null)
  const selectedOf = (field: string): string[] => {
    const f = filters[field]
    return f?.kind === 'set' ? f.values : []
  }

  const range = (field: string, label: string, scale: RangeScale, step?: number) => {
    const extent = columns[field]?.extent
    if (!extent || !Number.isFinite(extent.min) || !Number.isFinite(extent.max)) return null
    const f = filters[field]
    const current = f?.kind === 'range' ? f : undefined
    const domain: [number, number] =
      scale === 'log' ? [extent.min, extent.max] : [Math.floor(extent.min), Math.ceil(extent.max)]
    const facet = results?.rangeFacets[field]
    // Linear bins on a log track would pile into one bar; draw only matching histograms.
    const histogram = facet && facet.scale === scale ? toRangeHistogram(facet) : undefined
    const onChange = ({ min, max, includeUnknown }: RangeChange) => {
      const next: FieldFilter = { kind: 'range', includeUnknown }
      if (min !== undefined) next.min = min
      if (max !== undefined) next.max = max
      const noFilter = min === undefined && max === undefined && includeUnknown
      setFieldFilter(field, noFilter ? null : next)
    }
    return (
      <Group id={field}>
        <RangeFilter
          label={label}
          domain={domain}
          value={{ min: current?.min, max: current?.max }}
          includeUnknown={current?.includeUnknown ?? true}
          unknownCount={facet?.unknown ?? 0}
          histogram={histogram}
          scale={scale}
          step={step}
          onChange={onChange}
        />
      </Group>
    )
  }

  const checkboxes = (field: string, label: string) => {
    const column = columns[field]
    if (column?.kind !== 'cat') return null
    return (
      <Group id={field}>
        <CheckboxFacet
          label={label}
          options={checkboxOptions(column, facets[field])}
          selected={selectedOf(field)}
          onChange={setValues(field)}
        />
      </Group>
    )
  }

  const country = columns[FILTER_FIELDS.country]
  const health = columns[FILTER_FIELDS.health]
  const study = columns[FILTER_FIELDS.study]
  const countries =
    country?.kind === 'cat' ? countryOptions(country, facets[FILTER_FIELDS.country], lookups) : null
  const healthStates =
    health?.kind === 'cat' ? healthOptions(health, facets[FILTER_FIELDS.health], lookups) : null

  return (
    <FilterPanel
      selected={results?.selectedCount ?? null}
      total={datasetInfo?.rowCount ?? null}
      onReset={resetFilters}
      resetDisabled={!hasActiveFilters}
    >
      <ActiveFilterChips
        chips={chips}
        onRemove={(chip) => setFieldFilter(chip.field, chip.remove)}
      />
      {!loaded && <p className={styles.loading}>Filters appear once the data are loaded.</p>}
      {range(FILTER_FIELDS.age, 'Age (years)', 'linear', 1)}
      {checkboxes(FILTER_FIELDS.sex, 'Sex')}
      {range(FILTER_FIELDS.bmi, 'BMI', 'linear', 0.5)}
      {countries && (
        <Group id={FILTER_FIELDS.country}>
          <MultiSelect
            label="Continent and country"
            groups={countries.groups}
            options={countries.options}
            selected={selectedOf(FILTER_FIELDS.country)}
            onChange={setValues(FILTER_FIELDS.country)}
            placeholder="Search countries or continents"
          />
        </Group>
      )}
      {healthStates && (
        <Group id={FILTER_FIELDS.health}>
          <MultiSelect
            label="Health state"
            groups={healthStates.groups}
            options={healthStates.options}
            selected={selectedOf(FILTER_FIELDS.health)}
            onChange={setValues(FILTER_FIELDS.health)}
            placeholder="Search health states"
          />
        </Group>
      )}
      {checkboxes(FILTER_FIELDS.antibiotics, 'Antibiotics')}
      {study?.kind === 'cat' && (
        <Group id={FILTER_FIELDS.study}>
          <MultiSelect
            label="Study (BioProject)"
            options={studyOptions(study, facets[FILTER_FIELDS.study], names, datasetInfo?.studies)}
            selected={selectedOf(FILTER_FIELDS.study)}
            onChange={setValues(FILTER_FIELDS.study)}
            placeholder="Search studies or accessions"
          />
        </Group>
      )}
      {range(FILTER_FIELDS.depth, 'Sequencing depth', 'log')}
    </FilterPanel>
  )
}

function Group({ id, children }: { id: string; children: ReactNode }) {
  return (
    <div className={styles.group} data-testid={`filter-${id}`}>
      {children}
    </div>
  )
}
