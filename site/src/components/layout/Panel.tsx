import { useId, type ReactNode } from 'react'
import styles from './Panel.module.css'

export interface PanelProps {
  title: string
  subtitle?: ReactNode
  /** Controls in the panel header, right-aligned (e.g. a log/linear switch). */
  actions?: ReactNode
  children?: ReactNode
  /** Stable hook for tests and later phases, e.g. `panel-map`. */
  testId?: string
  /** Heading level for the title; use 3 for panels inside a section that has its own h2. */
  headingLevel?: 2 | 3
  className?: string
  /**
   * `card` (default) is a box with a fill and a border. `figure` is a numbered figure in the
   * landing style (ADR 0014): no box, a caption line with the serif subtitle after the title.
   */
  variant?: 'card' | 'figure'
  /**
   * Figure number shown before the title, e.g. `Fig. 1`. Hidden from assistive tech, so the
   * heading's accessible name stays the title.
   */
  figLabel?: string
}

/** Card with a titled header; the basic building block for map, plots and table. */
export function Panel({
  title,
  subtitle,
  actions,
  children,
  testId,
  headingLevel = 2,
  className,
  variant = 'card',
  figLabel,
}: PanelProps) {
  const titleId = useId()
  const Heading = headingLevel === 2 ? 'h2' : 'h3'
  return (
    <section
      className={[styles.panel, variant === 'figure' && styles.figure, className]
        .filter(Boolean)
        .join(' ')}
      aria-labelledby={titleId}
      data-testid={testId}
    >
      <div className={styles.head}>
        <div className={styles.titles}>
          {figLabel && (
            <span className={styles.figLabel} aria-hidden="true">
              {figLabel}
            </span>
          )}
          <Heading id={titleId} className={styles.title}>
            {title}
          </Heading>
          {subtitle != null && <p className={styles.subtitle}>{subtitle}</p>}
        </div>
        {actions != null && <div className={styles.actions}>{actions}</div>}
      </div>
      <div className={styles.body}>{children}</div>
    </section>
  )
}
