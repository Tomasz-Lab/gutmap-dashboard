import styles from './ChartSkeleton.module.css'

export interface ChartSkeletonProps {
  /** Height as a CSS length, ideally the chart's own, so the layout does not jump. */
  height?: string
}

/**
 * Pulsing block shown in place of a chart while the first results are computed. Hidden from
 * assistive tech: the page-level data status already announces the loading.
 */
export function ChartSkeleton({ height = '12rem' }: ChartSkeletonProps) {
  return (
    <div
      className={styles.skeleton}
      style={{ height }}
      aria-hidden="true"
      data-testid="chart-skeleton"
    />
  )
}
