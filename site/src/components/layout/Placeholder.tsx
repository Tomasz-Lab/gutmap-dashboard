import type { CSSProperties } from 'react'
import styles from './Placeholder.module.css'

export interface PlaceholderProps {
  /** What will appear here, e.g. "World map". */
  label: string
  /** When it arrives, e.g. "Coming in Phase 4". */
  hint?: string
  /** Minimum height as a CSS length. */
  minHeight?: string
}

/** Clearly labelled empty area that reserves space for content from a later phase. */
export function Placeholder({ label, hint, minHeight = '12rem' }: PlaceholderProps) {
  const style = { minHeight } satisfies CSSProperties
  return (
    <div className={styles.placeholder} style={style} data-placeholder="true">
      <span className={styles.label}>{label}</span>
      {hint != null && <span className={styles.hint}>{hint}</span>}
    </div>
  )
}
