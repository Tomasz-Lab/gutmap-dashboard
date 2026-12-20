import { lazy, Suspense, useSyncExternalStore } from 'react'
import { currentView, subscribeToView } from './features/landing/route'
import { importDashboard, importLanding } from './viewChunks'

// Both views are lazy chunks (#106); see viewChunks.ts for why they do not suspend once loaded.
const Landing = lazy(importLanding)
const Dashboard = lazy(importDashboard)

/** Landing at the site root, dashboard at `?view=explore` or any shared filter link (ADR 0010). */
export function Root() {
  const view = useSyncExternalStore(subscribeToView, currentView)
  return <Suspense fallback={null}>{view === 'landing' ? <Landing /> : <Dashboard />}</Suspense>
}
