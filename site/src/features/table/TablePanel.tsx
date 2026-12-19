import { Panel, Placeholder } from '../../components/layout'

/** Sample table panel. Owned by the Phase 6 work (#31). */
export function TablePanel() {
  return (
    <Panel
      title="Samples"
      subtitle="Selected samples with study and publication; previews the metadata export"
      testId="panel-table"
    >
      <Placeholder label="Sample table" hint="Coming in Phase 6" minHeight="18rem" />
    </Panel>
  )
}
