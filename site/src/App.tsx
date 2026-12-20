import {
  AppShell,
  DOCS_URL,
  Header,
  REPO_URL,
  SelectionAnnouncer,
  SummaryCounters,
} from './components/layout'
import { DataStatus } from './components/status'
import { ExportBarContainer } from './features/export/ExportBarContainer'
import { FilterSidebar } from './features/filters/FilterSidebar'
import { MapPanel } from './features/map/MapPanel'
import { PlotsSection } from './features/plots/PlotsSection'
import { TablePanel } from './features/table/TablePanel'
import { useDashboard } from './state'

/**
 * The dashboard page: composes one feature slot per area so parallel work does not collide.
 * Reads shared state from `useDashboard()` (wrap it in `<DashboardProvider>`).
 */
export default function App() {
  const { status, progress, error, results, retry, datasetInfo } = useDashboard()
  return (
    <AppShell
      header={<Header version={__APP_VERSION__} />}
      counters={
        <>
          <SelectionAnnouncer
            selected={results?.selectedCount ?? null}
            total={datasetInfo?.rowCount ?? null}
          />
          <SummaryCounters
            samples={results?.selectedCount ?? null}
            studies={results?.studyCount ?? null}
            countries={results?.countryCount ?? null}
          />
        </>
      }
      filters={<FilterSidebar />}
      exportBar={<ExportBarContainer />}
      footer={
        <p>
          gutMAP dashboard v{__APP_VERSION__} · <a href={REPO_URL}>Source on GitHub</a> ·{' '}
          <a href={DOCS_URL}>Documentation</a>
        </p>
      }
    >
      <DataStatus status={status} progress={progress} error={error} onRetry={retry} />
      <MapPanel />
      <PlotsSection />
      <TablePanel />
    </AppShell>
  )
}
