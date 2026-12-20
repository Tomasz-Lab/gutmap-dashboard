// App state for the dashboard UI; see docs/architecture.md ("UI state").
export {
  DashboardProvider,
  type CreateClient,
  type DashboardProviderProps,
} from './DashboardProvider'
export type { DashboardLookups, DashboardValue } from './context'
export { createSharedClients, sharedClients, type SharedClients } from './sharedClient'
export { resolveDataSource, type DataSource, type DataSourceEnv } from './dataSource'
export { hasActiveFilters, type DashboardState, type LoadStatus } from './store'
export { useDashboard } from './useDashboard'
export {
  URL_FILTER_FIELDS,
  URL_FORMAT_VERSION,
  decodeFilters,
  filterParams,
  replaceFilterParams,
  sanitizeFilters,
} from './urlFilters'
export { URL_SYNC_DELAY_MS, useUrlFilterSync } from './useUrlFilterSync'
export type { SelectionQueries } from './queries'
