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
   * `card` (default): a bordered surface. `figure`: no card, the panel reads as a numbered
   * figure on the page ground with an inline caption (ADR 0014 §3).
   */
  variant?: 'card' | 'figure'
  /** Figure number shown before the title, e.g. "Fig. 2a"; `aria-hidden`, so the heading's
   * accessible name stays the title. */
  figureLabel?: string
}

/** Card (or figure) with a titled header; the basic building block for map, plots and table. */
export function Panel({
  title,
  subtitle,
  actions,
  children,
  testId,
  headingLevel = 2,
  className,
  variant = 'card',
  figureLabel,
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
          {figureLabel != null && (
            <span className={styles.figureLabel} aria-hidden="true">
              {figureLabel}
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
