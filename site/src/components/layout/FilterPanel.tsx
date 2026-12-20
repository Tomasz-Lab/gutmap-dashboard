import { useRef, type ReactNode } from 'react'
import { Button } from './Button'
import { formatCount } from './format'
import styles from './FilterPanel.module.css'

export interface FilterPanelProps {
  /** Samples matching all active filters; `null` while data are not loaded. */
  selected: number | null
  /** Samples in the whole dataset; `null` while data are not loaded. */
  total: number | null
  onReset?: () => void
  /** "Reset all" is disabled when nothing is filtered. */
  resetDisabled?: boolean
  /** Filter widgets (and the active-filter chips), stacked vertically. */
  children?: ReactNode
}

/** Id of the "Filters" heading; focus lands there when the last filter is cleared. */
export const FILTERS_HEADING_ID = 'filters-heading'

/**
 * Content of the left filter column: heading, counter, Reset all, filter widgets. The counter is
 * not a live region: `SelectionAnnouncer` announces the selection, debounced, for the whole page.
 */
export function FilterPanel({
  selected,
  total,
  onReset,
  resetDisabled = true,
  children,
}: FilterPanelProps) {
  const headingRef = useRef<HTMLHeadingElement>(null)
  // "Reset all" disables itself; move focus to the heading so it does not fall back to <body>.
  const reset = () => {
    onReset?.()
    headingRef.current?.focus()
  }
  return (
    <div className={styles.panel} data-testid="filter-panel">
      <div className={styles.head}>
        <h2 id={FILTERS_HEADING_ID} ref={headingRef} className={styles.title} tabIndex={-1}>
          Filters
        </h2>
        <Button variant="ghost" size="sm" onClick={reset} disabled={resetDisabled}>
          Reset all
        </Button>
      </div>
      <p className={styles.count} data-testid="filter-live-count">
        <strong>{formatCount(selected)}</strong> of {formatCount(total)} samples
      </p>
      <div className={styles.filters}>{children}</div>
    </div>
  )
}

export interface FilterGroupProps {
  title: string
  children?: ReactNode
}

/** One labelled filter block in the filter panel. */
export function FilterGroup({ title, children }: FilterGroupProps) {
  return (
    <div className={styles.group}>
      <h3 className={styles.groupTitle}>{title}</h3>
      {children}
    </div>
  )
}
