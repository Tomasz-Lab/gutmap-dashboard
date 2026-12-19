import { FilterGroup, FilterPanel, Placeholder } from '../../components/layout'
import { useDashboard } from '../../state'

/** Filters from the spec, in display order (widgets are wired in Phase 3). */
const FILTERS = [
  { id: 'age', title: 'Age', widget: 'Range slider' },
  { id: 'sex', title: 'Sex', widget: 'Checkboxes' },
  { id: 'bmi', title: 'BMI', widget: 'Range slider' },
  { id: 'country', title: 'Continent and country', widget: 'Grouped multi-select' },
  { id: 'health', title: 'Health state', widget: 'Searchable multi-select' },
  { id: 'antibiotics', title: 'Antibiotics', widget: 'Checkboxes' },
  { id: 'study', title: 'Study (BioProject)', widget: 'Searchable multi-select' },
  { id: 'depth', title: 'Sequencing depth', widget: 'Range slider' },
  { id: 'mags', title: 'MAGs per sample', widget: 'Range slider' },
  { id: 'data', title: 'Data available', widget: 'Checkboxes' },
] as const

/** Left filter panel. Owned by the Phase 3 work (#20–#24). */
export function FilterSidebar() {
  const { results, datasetInfo, hasActiveFilters, resetFilters } = useDashboard()
  return (
    <FilterPanel
      selected={results?.selectedCount ?? null}
      total={datasetInfo?.rowCount ?? null}
      onReset={resetFilters}
      resetDisabled={!hasActiveFilters}
    >
      {FILTERS.map((filter) => (
        <FilterGroup key={filter.id} title={filter.title}>
          <Placeholder label={filter.widget} minHeight="2rem" />
        </FilterGroup>
      ))}
    </FilterPanel>
  )
}
