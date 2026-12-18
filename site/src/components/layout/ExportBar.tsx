import type { ReactNode } from 'react'
import { Button } from './Button'
import { formatCount } from './format'
import styles from './ExportBar.module.css'

export interface ExportBarProps {
  /** Number of samples in the current selection; `null` while data are not loaded. */
  selected: number | null
  /**
   * Export controls. Defaults to disabled placeholder buttons until the export
   * feature lands (Phase 6).
   */
  children?: ReactNode
}

/** Export actions for the current selection; sticks to the bottom of the viewport. */
export function ExportBar({ selected, children }: ExportBarProps) {
  const count = selected ?? 0
  return (
    <section className={styles.bar} aria-label="Export" data-testid="export-bar">
      <div className={styles.inner}>
        <p className={styles.count} aria-live="polite" data-testid="export-count">
          <strong>{formatCount(count)}</strong> {count === 1 ? 'sample' : 'samples'} selected
        </p>
        <div className={styles.actions}>
          {children ?? (
            <>
              <Button size="sm" disabled>
                Sample IDs (TXT)
              </Button>
              <Button size="sm" disabled>
                Sample IDs (CSV)
              </Button>
              <Button size="sm" disabled>
                Metadata (CSV)
              </Button>
              <Button size="sm" variant="primary" disabled>
                Download command
              </Button>
            </>
          )}
        </div>
      </div>
    </section>
  )
}
