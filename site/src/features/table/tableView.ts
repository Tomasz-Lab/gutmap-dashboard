// Table view state shared by the sample table and the export bar (they sit in different page
// slots): visible columns (persisted in localStorage) and the current sort.
import { useSyncExternalStore } from 'react'
import type { RowsSort } from '../../worker/rows'

export const VISIBLE_COLUMNS_KEY = 'gutmap.table.columns.v1'

export interface TableView {
  /** Visible column names chosen by the user; `null` = the defaults from `columns.json`. */
  visible: string[] | null
  sort: RowsSort | null
}

function readStored(): string[] | null {
  try {
    const raw = globalThis.localStorage?.getItem(VISIBLE_COLUMNS_KEY)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) && parsed.every((v) => typeof v === 'string') ? parsed : null
  } catch {
    return null
  }
}

function writeStored(visible: string[] | null) {
  try {
    if (visible) globalThis.localStorage?.setItem(VISIBLE_COLUMNS_KEY, JSON.stringify(visible))
    else globalThis.localStorage?.removeItem(VISIBLE_COLUMNS_KEY)
  } catch {
    // Storage full or blocked: the choice just is not remembered.
  }
}

let view: TableView = { visible: readStored(), sort: null }
const listeners = new Set<() => void>()

function update(next: Partial<TableView>) {
  view = { ...view, ...next }
  for (const l of listeners) l()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function setVisibleColumns(visible: string[] | null) {
  writeStored(visible)
  update({ visible })
}

export function setSort(sort: RowsSort | null) {
  update({ sort })
}

/** Re-read localStorage and clear the sort (tests). */
export function resetTableView() {
  view = { visible: readStored(), sort: null }
  for (const l of listeners) l()
}

export function useTableView(): TableView {
  return useSyncExternalStore(subscribe, () => view)
}

export interface ColumnDef {
  name: string
  label: string
  kind: 'id' | 'text' | 'cat' | 'num'
  group: string
  unit?: string
  defaultVisible: boolean
}

/**
 * Visible columns in table order: the stored choice filtered to existing columns, or the
 * `default_visible` ones when nothing valid is stored.
 */
export function visibleColumns(all: ColumnDef[], visible: string[] | null): ColumnDef[] {
  if (visible) {
    const chosen = new Set(visible)
    const cols = all.filter((c) => chosen.has(c.name))
    if (cols.length > 0) return cols
  }
  const defaults = all.filter((c) => c.defaultVisible)
  return defaults.length > 0 ? defaults : all
}
