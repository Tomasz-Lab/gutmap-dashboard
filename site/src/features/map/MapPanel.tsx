import { Panel, Placeholder } from '../../components/layout'

/** World map panel. Owned by the Phase 4 work (#27). */
export function MapPanel() {
  return (
    <Panel
      title="Samples by country"
      subtitle="Sample count per country for the current selection"
      testId="panel-map"
    >
      <Placeholder label="World map" hint="Coming in Phase 4" minHeight="26rem" />
    </Panel>
  )
}
