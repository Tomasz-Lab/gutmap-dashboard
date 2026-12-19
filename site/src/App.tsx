import {
  AppShell,
  DOCS_URL,
  ExportBar,
  FilterGroup,
  FilterPanel,
  Header,
  Panel,
  PanelSection,
  Placeholder,
  REPO_URL,
  SummaryCounters,
} from './components/layout'
import { DataStatus } from './components/status'
import { useDashboard } from './state'

/** Filters from the spec, in display order (widgets arrive in Phase 3). */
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

/** Plot panels below the map, in display order (charts arrive in Phase 5). */
const PLOTS = [
  { id: 'age', title: 'Age', subtitle: 'Histogram, 5-year bins' },
  { id: 'bmi', title: 'BMI', subtitle: 'Histogram with 18.5 / 25 / 30 reference lines' },
  { id: 'health', title: 'Health state', subtitle: 'Top 15 plus other' },
  { id: 'sex', title: 'Sex', subtitle: 'Female, male, unknown' },
  { id: 'depth', title: 'Sequencing depth', subtitle: 'Histogram, log scale' },
  { id: 'antibiotics', title: 'Antibiotics', subtitle: 'Yes, no, unknown' },
  { id: 'study', title: 'Samples per study', subtitle: 'Top 15 plus other' },
  { id: 'completeness', title: 'Metadata completeness', subtitle: 'Known vs unknown per field' },
] as const

/** The dashboard page. Reads everything from `useDashboard()` (wrap it in `<DashboardProvider>`). */
export default function App() {
  const { status, progress, error, results, datasetInfo, hasActiveFilters, resetFilters, retry } =
    useDashboard()
  return (
    <AppShell
      header={<Header version={__APP_VERSION__} />}
      counters={
        <SummaryCounters
          samples={results?.selectedCount ?? null}
          studies={results?.studyCount ?? null}
          countries={results?.countryCount ?? null}
        />
      }
      filters={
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
      }
      exportBar={<ExportBar selected={results?.selectedCount ?? null} />}
      footer={
        <p>
          gutMAP dashboard v{__APP_VERSION__} · <a href={REPO_URL}>Source on GitHub</a> ·{' '}
          <a href={DOCS_URL}>Documentation</a>
        </p>
      }
    >
      <DataStatus status={status} progress={progress} error={error} onRetry={retry} />

      <Panel
        title="Samples by country"
        subtitle="Sample count per country for the current selection"
        testId="panel-map"
      >
        <Placeholder label="World map" hint="Coming in Phase 4" minHeight="26rem" />
      </Panel>

      <PanelSection title="Distributions" testId="plots">
        {PLOTS.map((plot) => (
          <Panel
            key={plot.id}
            title={plot.title}
            subtitle={plot.subtitle}
            headingLevel={3}
            testId={`panel-plot-${plot.id}`}
          >
            <Placeholder label={`${plot.title} chart`} hint="Coming in Phase 5" />
          </Panel>
        ))}
      </PanelSection>

      <Panel
        title="Samples"
        subtitle="Selected samples with study and publication; previews the metadata export"
        testId="panel-table"
      >
        <Placeholder label="Sample table" hint="Coming in Phase 6" minHeight="18rem" />
      </Panel>
    </AppShell>
  )
}
