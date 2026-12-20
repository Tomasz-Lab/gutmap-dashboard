import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import styles from './VirtualTable.module.css'

export interface VirtualColumn {
  key: string
  header: ReactNode
  /** CSS grid track, e.g. `9rem` or `minmax(12rem, 1fr)`. */
  width: string
  align?: 'start' | 'end'
  /** Mono, tabular cells (identifiers and numbers). */
  mono?: boolean
  /** Full header text for the tooltip (e.g. with the unit). */
  title?: string
}

export type SortDir = 'asc' | 'desc'

export interface VirtualTableProps<Row> {
  /** Accessible name of the table. */
  label: string
  columns: VirtualColumn[]
  rowCount: number
  /** The row at `index`, or `undefined` while it is being fetched (a placeholder is shown). */
  getRow(index: number): Row | undefined
  renderCell(row: Row, columnIndex: number): ReactNode
  sort: { column: string; dir: SortDir } | null
  onSort(column: string): void
  /**
   * Called after every scroll or resize with the rows to fetch (`start … end`, in view plus
   * overscan) and the rows actually in view (`viewStart … viewEnd`), end exclusive.
   */
  onRangeChange(start: number, end: number, viewStart: number, viewEnd: number): void
  /** Fixed row height in px. */
  rowHeight?: number
  /** Viewport height in px. */
  height?: number
  emptyMessage?: ReactNode
  /** Changes reset the scroll position (e.g. a new selection or sort). */
  resetKey?: string
  testId?: string
}

const OVERSCAN = 8

/**
 * A table that renders only the rows in view: fixed row height, one scroll container for both
 * axes, sticky header. ARIA table semantics with `aria-rowcount` / `aria-rowindex` so screen
 * readers know the full size.
 */
export function VirtualTable<Row>({
  label,
  columns,
  rowCount,
  getRow,
  renderCell,
  sort,
  onSort,
  onRangeChange,
  rowHeight = 34,
  height = 440,
  emptyMessage = 'No rows',
  resetKey,
  testId,
}: VirtualTableProps<Row>) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const [scrollTop, setScrollTop] = useState(0)
  const [viewport, setViewport] = useState(height)
  const frame = useRef(0)

  // jsdom has no layout (clientHeight 0): fall back to the configured height.
  useLayoutEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const measure = () => setViewport(el.clientHeight || height)
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [height])

  // Back to the top on a new sort; the scroll event updates `scrollTop`.
  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0
  }, [resetKey])

  useEffect(() => () => cancelAnimationFrame(frame.current), [])

  const onScroll = useCallback(() => {
    cancelAnimationFrame(frame.current)
    frame.current = requestAnimationFrame(() => {
      if (scrollRef.current) setScrollTop(scrollRef.current.scrollTop)
    })
  }, [])

  // The header (one row height) covers the top of the viewport.
  const viewStart = Math.min(rowCount, Math.floor(scrollTop / rowHeight))
  const viewEnd = Math.min(
    rowCount,
    Math.max(viewStart, Math.floor((scrollTop + viewport) / rowHeight) - 1),
  )
  const first = Math.max(0, viewStart - OVERSCAN)
  const last = Math.min(rowCount, viewEnd + 1 + OVERSCAN)

  useEffect(() => {
    onRangeChange(first, last, viewStart, viewEnd)
  }, [first, last, viewStart, viewEnd, onRangeChange])

  const template = columns.map((c) => c.width).join(' ')
  const rows: ReactNode[] = []
  for (let index = first; index < last; index++) {
    const row = getRow(index)
    rows.push(
      <div
        key={index}
        role="row"
        aria-rowindex={index + 2}
        className={styles.row}
        style={{ transform: `translateY(${index * rowHeight}px)`, height: rowHeight }}
        data-testid="table-row"
      >
        {columns.map((c, ci) => (
          <div
            key={c.key}
            role="cell"
            className={[styles.cell, c.align === 'end' && styles.end, c.mono && styles.mono]
              .filter(Boolean)
              .join(' ')}
          >
            {row === undefined ? (
              <span className={styles.skeleton} aria-label="Loading" />
            ) : (
              renderCell(row, ci)
            )}
          </div>
        ))}
      </div>,
    )
  }

  return (
    <div
      ref={scrollRef}
      className={styles.scroll}
      style={{ height, ['--table-columns' as string]: template }}
      onScroll={onScroll}
      data-testid={testId}
    >
      <div
        role="table"
        aria-label={label}
        aria-rowcount={rowCount + 1}
        aria-colcount={columns.length}
        className={styles.table}
      >
        <div role="rowgroup" className={styles.head}>
          <div role="row" aria-rowindex={1} className={styles.headRow}>
            {columns.map((c) => {
              const dir = sort?.column === c.key ? sort.dir : null
              return (
                <div
                  key={c.key}
                  role="columnheader"
                  aria-sort={dir === 'asc' ? 'ascending' : dir === 'desc' ? 'descending' : 'none'}
                  className={c.align === 'end' ? `${styles.th} ${styles.end}` : styles.th}
                >
                  <button
                    type="button"
                    className={styles.sortButton}
                    onClick={() => onSort(c.key)}
                    title={c.title}
                  >
                    <span className={styles.headerText}>{c.header}</span>
                    <span className={styles.sortIcon} aria-hidden="true" data-dir={dir ?? 'none'}>
                      {dir === 'asc' ? '\u25b2' : dir === 'desc' ? '\u25bc' : '\u21c5'}
                    </span>
                  </button>
                </div>
              )
            })}
          </div>
        </div>
        <div role="rowgroup" className={styles.body} style={{ height: rowCount * rowHeight }}>
          {rows}
        </div>
      </div>
      {rowCount === 0 && <p className={styles.empty}>{emptyMessage}</p>}
    </div>
  )
}
