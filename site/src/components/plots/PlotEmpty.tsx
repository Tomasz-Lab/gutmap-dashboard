import styles from './plots.module.css'

export interface PlotEmptyProps {
  message?: string
  /** Minimum height as a CSS length, to keep the layout stable. */
  minHeight?: string
}

/** Friendly empty state shown instead of a chart when the selection has no samples. */
export function PlotEmpty({
  message = 'No samples match the current filters.',
  minHeight = '8rem',
}: PlotEmptyProps) {
  return (
    <div className={styles.empty} style={{ minHeight }} role="status" data-testid="plot-empty">
      <span>{message}</span>
    </div>
  )
}
