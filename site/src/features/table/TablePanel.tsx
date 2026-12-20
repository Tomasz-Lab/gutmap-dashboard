import { useCallback, useMemo, useState } from 'react'
import { formatCount, Panel, Placeholder } from '../../components/layout'
import { ColumnPicker, VirtualTable, type VirtualColumn } from '../../components/table'
import { useDashboard } from '../../state'
import type { CellValue } from '../../worker/rows'
import { columnWidth, renderCell } from './cells'
import { useColumnDefs } from './columns'
import { setSort, setVisibleColumns, useTableView, visibleColumns } from './tableView'
import { useRowBlocks } from './useRowBlocks'
import styles from './TablePanel.module.css'

const ROW_HEIGHT = 34

/** Sample table over the current selection (#31); previews the metadata export. */
export function TablePanel() {
  const { status, results, getRows } = useDashboard()
  const allColumns = useColumnDefs()
  const view = useTableView()
  const shown = useMemo(() => visibleColumns(allColumns, view.visible), [allColumns, view.visible])
  const names = useMemo(() => shown.map((c) => c.name), [shown])
  // A sort on a column that is no longer shown is dropped.
  const sort = view.sort && names.includes(view.sort.column) ? view.sort : null
  const { getRow, onRangeChange, error } = useRowBlocks({
    getRows,
    selection: results,
    columns: names,
    sort,
  })
  const [range, setRange] = useState<[number, number]>([0, 0])

  const onRange = useCallback(
    (start: number, end: number, viewStart: number, viewEnd: number) => {
      setRange([viewStart, viewEnd])
      onRangeChange(start, end)
    },
    [onRangeChange],
  )

  const columns: VirtualColumn[] = useMemo(
    () =>
      shown.map((c) => ({
        key: c.name,
        header: c.label,
        title: c.unit ? `${c.label} (${c.unit})` : c.label,
        width: columnWidth(c),
        align: c.kind === 'num' ? 'end' : 'start',
        mono: c.kind === 'num' || c.kind === 'id',
      })),
    [shown],
  )

  const onSort = useCallback(
    (column: string) => {
      // Cycle: ascending → descending → off.
      if (sort?.column !== column) setSort({ column, dir: 'asc' })
      else if (sort.dir === 'asc') setSort({ column, dir: 'desc' })
      else setSort(null)
    },
    [sort],
  )

  const total = results?.selectedCount ?? 0
  const visibleSet = useMemo(() => new Set(names), [names])

  if (status !== 'ready' || !results) {
    return (
      <Panel title="Samples" subtitle={SUBTITLE} testId="panel-table" {...FIGURE}>
        <Placeholder
          label="Sample table"
          hint={status === 'error' ? 'Data not loaded' : 'Loading samples…'}
          minHeight="18rem"
        />
      </Panel>
    )
  }

  const firstShown = Math.min(total, range[0] + 1)
  const lastShown = Math.max(firstShown, range[1])

  return (
    <Panel
      title="Samples"
      subtitle={SUBTITLE}
      testId="panel-table"
      {...FIGURE}
      actions={
        <ColumnPicker
          columns={allColumns}
          visible={visibleSet}
          onChange={setVisibleColumns}
          onReset={() => setVisibleColumns(null)}
        />
      }
    >
      <VirtualTable<CellValue[]>
        label="Selected samples"
        testId="sample-table"
        columns={columns}
        rowCount={total}
        rowHeight={ROW_HEIGHT}
        getRow={getRow}
        renderCell={(row, ci) => renderCell(shown[ci]!, row[ci] ?? null)}
        sort={sort}
        onSort={onSort}
        onRangeChange={onRange}
        resetKey={`${sort?.column}:${sort?.dir}`}
        emptyMessage="No samples match the current filters."
      />
      <div className={styles.footer}>
        <p data-testid="table-count">
          {total === 0 ? (
            'No samples'
          ) : (
            <>
              Rows {formatCount(firstShown)}–{formatCount(lastShown)} of{' '}
              <strong>{formatCount(total)}</strong> selected samples
            </>
          )}
        </p>
        {error && (
          <p role="alert" className={styles.error}>
            Could not load rows: {error}
          </p>
        )}
        <p className={styles.hint}>
          Study links open the ENA record, PMIDs open PubMed. Please cite the original studies.
        </p>
      </div>
    </Panel>
  )
}

const SUBTITLE = 'selected samples with study and publication; previews the metadata export.'

/** Table 1 of the page's figures (ADR 0014 §3). */
const FIGURE = { variant: 'figure', figureLabel: 'Table 1' } as const
