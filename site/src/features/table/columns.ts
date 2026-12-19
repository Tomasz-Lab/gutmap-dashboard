import { useMemo } from 'react'
import { useDashboard } from '../../state'
import type { ColumnDef } from './tableView'

/**
 * Every column the table can show, in `columns.json` order (then any dataset column the
 * lookup does not list). Without `columns.json`, the dataset columns with their names as labels.
 */
export function useColumnDefs(): ColumnDef[] {
  const { datasetInfo, lookups } = useDashboard()
  return useMemo(() => {
    if (!datasetInfo) return []
    const present = new Map(datasetInfo.columns.map((c) => [c.name, c]))
    const defs: ColumnDef[] = []
    for (const m of lookups?.columns ?? []) {
      if (!present.has(m.name)) continue
      defs.push({
        name: m.name,
        label: m.label,
        kind: m.kind,
        group: m.group,
        unit: m.unit,
        defaultVisible: m.default_visible,
      })
    }
    const listed = new Set(defs.map((d) => d.name))
    const fallback = defs.length === 0
    for (const c of datasetInfo.columns) {
      if (listed.has(c.name)) continue
      defs.push({
        name: c.name,
        label: c.name,
        kind: c.kind,
        group: 'other',
        defaultVisible: fallback,
      })
    }
    return defs
  }, [datasetInfo, lookups])
}
