// Row and export queries on the current selection (#31, #32), exposed via `useDashboard()`.
import type {
  EngineClient,
  ExportedFile,
  ExportRequest,
  RowsPage,
  RowsRequest,
} from '../worker/client'

export interface SelectionQueries {
  /**
   * Rows of the current selection, sorted in the worker. Resolves `null` when the filters
   * changed before the rows arrived (drop them, like stale results).
   */
  getRows(request: RowsRequest): Promise<RowsPage | null>
  /** The current selection as a file built in the worker; `null` when superseded. */
  exportSelection(request: ExportRequest): Promise<ExportedFile | null>
}

const notReady = () => Promise.reject(new Error('the data are not loaded yet'))

/** Bind the queries to the loaded engine client (`null` while loading). */
export function selectionQueries(client: EngineClient | null): SelectionQueries {
  return {
    getRows: (request) => client?.getRows?.(request) ?? notReady(),
    exportSelection: (request) => client?.exportSelection?.(request) ?? notReady(),
  }
}
