import { lazy, Suspense, useSyncExternalStore } from 'react'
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
import { PLOT_HISTOGRAMS } from './components/plots/adapters'
import type { EvaluateOptions } from './engine'
import { currentView, subscribeToView } from './features/landing/route'
import { DashboardProvider, sharedClients, useDashboard } from './state'

/** Histogram bins for the plots; a module constant, so the provider sees a stable object. */
const EVALUATE_OPTIONS: EvaluateOptions = { histograms: PLOT_HISTOGRAMS }

// The landing is a small lazy chunk; the dashboard stays in the entry chunk (ADR 0010).
const Landing = lazy(() => import('./features/landing/Landing'))

/** Dashboard entries reuse the worker the landing preloaded (or an earlier entry loaded). */
const createSharedClient = sharedClients.createClient

/**
 * Landing at the site root, dashboard at `?view=explore` or any shared filter link (ADR 0010).
 * The dashboard's provider mounts on every entry, so it always reads the filters from the URL;
 * its data come from the shared client, so an entry after the landing's preload (or a
 * back/forward) does not load them again (#105).
 */
export function Root() {
  const view = useSyncExternalStore(subscribeToView, currentView)
  if (view === 'landing') {
    return (
      <Suspense fallback={null}>
        <Landing />
      </Suspense>
    )
  }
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
