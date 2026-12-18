import { useId, type ReactNode } from 'react'
import styles from './PanelSection.module.css'

export interface PanelSectionProps {
  /** Section heading (h2); put `<Panel headingLevel={3}>` inside. */
  title: string
  /** Responsive grid of panels; columns are at least `minColumnWidth` wide. */
  children: ReactNode
  testId?: string
  /** CSS length, default `24rem`. */
  minColumnWidth?: string
}

/** Titled section that lays out panels in a responsive grid (used for the plots). */
export function PanelSection({
  title,
  children,
  testId,
  minColumnWidth = '24rem',
}: PanelSectionProps) {
  const titleId = useId()
  return (
    <section className={styles.section} aria-labelledby={titleId} data-testid={testId}>
      <h2 id={titleId} className={styles.title}>
        {title}
      </h2>
      <div
        className={styles.grid}
        style={{
          gridTemplateColumns: `repeat(auto-fill, minmax(min(100%, ${minColumnWidth}), 1fr))`,
        }}
      >
        {children}
      </div>
    </section>
  )
}
