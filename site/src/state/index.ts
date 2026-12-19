// App state for the dashboard UI; see docs/architecture.md ("UI state").
export {
  DashboardProvider,
  type CreateClient,
  type DashboardProviderProps,
} from './DashboardProvider'
export type { DashboardLookups, DashboardValue } from './context'
export { resolveDataSource, type DataSource, type DataSourceEnv } from './dataSource'
export { hasActiveFilters, type DashboardState, type LoadStatus } from './store'
export { useDashboard } from './useDashboard'
