import { ExportBar } from '../../components/layout'
import { useDashboard } from '../../state'

/** Sticky export bar. Owned by the Phase 6 work (#32). */
export function ExportBarContainer() {
  const { results } = useDashboard()
  return <ExportBar selected={results?.selectedCount ?? null} />
}
