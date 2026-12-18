import type { ReactNode } from 'react'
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

/** Content of the left filter column: heading, live counter, Reset all, filter widgets. */
export function FilterPanel({
  selected,
  total,
  onReset,
  resetDisabled = true,
  children,
}: FilterPanelProps) {
  return (
    <div className={styles.panel} data-testid="filter-panel">
      <div className={styles.head}>
        <h2 className={styles.title}>Filters</h2>
        <Button variant="ghost" size="sm" onClick={onReset} disabled={resetDisabled}>
          Reset all
        </Button>
      </div>
      <p className={styles.count} aria-live="polite" data-testid="filter-live-count">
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
