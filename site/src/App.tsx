import {
  AppShell,
  DOCS_URL,
  Header,
  REPO_URL,
  SelectionAnnouncer,
  SummaryCounters,
} from './components/layout'
import { DataStatus } from './components/status'
import { AskEntry } from './features/ask/AskEntry'
import { ExportBarContainer } from './features/export/ExportBarContainer'
import { FilterSidebar } from './features/filters/FilterSidebar'
import { MapPanel } from './features/map/MapPanel'
import { PlotsSection } from './features/plots/PlotsSection'
import { TablePanel } from './features/table/TablePanel'
import { PLOT_HISTOGRAMS } from './components/plots/adapters'
import type { EvaluateOptions } from './engine'
import { DashboardProvider, sharedClients, useDashboard } from './state'
import styles from './App.module.css'

/** Histogram bins for the plots; a module constant, so the provider sees a stable object. */
const EVALUATE_OPTIONS: EvaluateOptions = { histograms: PLOT_HISTOGRAMS }

/** Dashboard entries reuse the worker the landing preloaded (or an earlier entry loaded). */
const createSharedClient = sharedClients.createClient

/**
 * The dashboard view with its provider, which `Root` renders from the lazy dashboard chunk
 * (#106). The provider mounts on every entry, so it always reads the filters from
 * the URL; its data come from the shared client, so an entry after the landing's preload (or a
 * back/forward) does not load them again (#105).
 */
export function DashboardView() {
  return (
    <DashboardProvider evaluateOptions={EVALUATE_OPTIONS} createClient={createSharedClient}>
      <App />
    </DashboardProvider>
  )
}

/**
 * The dashboard page: composes one feature slot per area so parallel work does not collide.
 * Reads shared state from `useDashboard()` (wrap it in `<DashboardProvider>`).
 */
export default function App() {
  const { status, progress, error, results, retry, datasetInfo } = useDashboard()
  return (
    <AppShell
      header={<Header version={__APP_VERSION__} source={datasetInfo?.manifest.source} />}
      counters={
        <>
          <SelectionAnnouncer
            selected={results?.selectedCount ?? null}
            total={datasetInfo?.rowCount ?? null}
            revision={results}
          />
          <SummaryCounters
            samples={results?.selectedCount ?? null}
            studies={results?.studyCount ?? null}
            countries={results?.countryCount ?? null}
            totalSamples={datasetInfo?.rowCount ?? null}
          />
        </>
      }
      filters={
        <>
          <AskEntry />
          <FilterSidebar />
        </>
      }
      exportBar={<ExportBarContainer />}
      footer={
        <p>
          gutMAP dashboard v{__APP_VERSION__} · <a href={REPO_URL}>Source on GitHub</a> ·{' '}
          <a href={DOCS_URL}>Documentation</a>
        </p>
      }
    >
      <DataStatus status={status} progress={progress} error={error} onRetry={retry} />
      {/* The loading status lies over the top of the figures: until the data are in, what it
          covers (e.g. the map's Log/Linear toggle) is inert, so Tab cannot reach a hidden
          control (WCAG 2.4.11). The status itself stays outside, readable. */}
      <div className={styles.results} inert={status === 'loading'} data-testid="results">
        <MapPanel />
        <PlotsSection />
        <TablePanel />
      </div>
    </AppShell>
  )
}
