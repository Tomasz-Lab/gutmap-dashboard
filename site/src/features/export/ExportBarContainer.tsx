import { useId, useMemo, useState } from 'react'
import { Button, ExportBar } from '../../components/layout'
import { useDashboard } from '../../state'
import type { ExportFormat } from '../../worker/rows'
import { useColumnDefs } from '../table/columns'
import { useTableView, visibleColumns } from '../table/tableView'
import { exportFileName, saveFile } from './download'
import styles from './ExportBarContainer.module.css'

export const DOWNLOAD_COMMAND_HINT = 'Available once S3 file locations are added (backlog #35)'

type MetadataScope = 'visible' | 'all'

/**
 * Sticky export bar (#32): sample IDs as TXT / CSV and the metadata of the selection as CSV,
 * all built in the worker. Rows follow the table's sort; metadata uses the table's visible
 * columns or all columns.
 */
export function ExportBarContainer() {
  const { status, results, exportSelection } = useDashboard()
  const allColumns = useColumnDefs()
  const view = useTableView()
  const shown = useMemo(() => visibleColumns(allColumns, view.visible), [allColumns, view.visible])
  const [scope, setScope] = useState<MetadataScope>('visible')
  const [busy, setBusy] = useState<ExportFormat | null>(null)
  const [error, setError] = useState<string | null>(null)
  const hintId = useId()

  const count = results?.selectedCount ?? 0
  const disabled = status !== 'ready' || !results || count === 0 || busy !== null
  const sort = view.sort && shown.some((c) => c.name === view.sort?.column) ? view.sort : null

  async function download(format: ExportFormat) {
    setBusy(format)
    setError(null)
    try {
      const columns =
        format === 'metadata-csv'
          ? (scope === 'all' ? allColumns : shown).map((c) => c.name)
          : undefined
      const file = await exportSelection({ format, columns, sort })
      // `null`: the filters changed meanwhile; the user clicks again on the new selection.
      if (file) saveFile(file.buffer, exportFileName(format, file.rowCount), format)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(null)
    }
  }

  const label = (format: ExportFormat, text: string) => (busy === format ? 'Preparing…' : text)

  return (
    <ExportBar selected={results?.selectedCount ?? null}>
      {error && (
        <p role="alert" className={styles.error}>
          Export failed: {error}
        </p>
      )}
      <div className={styles.group} role="group" aria-label="Sample IDs">
        <Button size="sm" disabled={disabled} onClick={() => void download('ids-txt')}>
          {label('ids-txt', 'Sample IDs (TXT)')}
        </Button>
        <Button size="sm" disabled={disabled} onClick={() => void download('ids-csv')}>
          {label('ids-csv', 'Sample IDs (CSV)')}
        </Button>
      </div>
      <div className={styles.group} role="group" aria-label="Metadata">
        <Button size="sm" disabled={disabled} onClick={() => void download('metadata-csv')}>
          {label('metadata-csv', 'Metadata (CSV)')}
        </Button>
        <select
          className={styles.select}
          aria-label="Metadata columns"
          value={scope}
          onChange={(e) => setScope(e.target.value as MetadataScope)}
          disabled={status !== 'ready'}
        >
          <option value="visible">Table columns ({shown.length})</option>
          <option value="all">All columns ({allColumns.length})</option>
        </select>
      </div>
      <span className={styles.tooltipWrap}>
        <Button
          size="sm"
          variant="primary"
          className={styles.inert}
          aria-disabled="true"
          aria-describedby={hintId}
          onClick={(e) => e.preventDefault()}
        >
          Download command
        </Button>
        <span id={hintId} role="tooltip" className={styles.tooltip}>
          {DOWNLOAD_COMMAND_HINT}
        </span>
      </span>
    </ExportBar>
  )
}
