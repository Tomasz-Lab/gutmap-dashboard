import type { CompletenessItem } from './adapters'
import { completenessText, formatShare } from './format'
import { PlotEmpty } from './PlotEmpty'
import styles from './plots.module.css'

export interface CompletenessBarsProps {
  /** Fields sorted by completeness (use `completenessFromResults`). */
  items: readonly CompletenessItem[]
  testId?: string
}

/** Compact list of known (coloured) vs unknown (grey) share per metadata field. */
export function CompletenessBars({ items, testId }: CompletenessBarsProps) {
  const selected = items[0] ? items[0].known + items[0].unknown : 0
  if (items.length === 0 || selected === 0) return <PlotEmpty />
  return (
    <ul className={styles.completeness} data-testid={testId} aria-label="Metadata completeness">
      {items.map((item) => {
        const total = item.known + item.unknown
        const pct = total > 0 ? (item.known / total) * 100 : 0
        const text = completenessText(item)
        return (
          <li key={item.name} className={styles.row} title={text} aria-label={text}>
            <span className={styles.rowLabel}>{item.label}</span>
            <span className={styles.track} aria-hidden="true">
              <span className={styles.fill} style={{ width: `${pct}%` }} />
            </span>
            <span className={styles.rowValue} aria-hidden="true">
              {formatShare(item.known, total)}
            </span>
          </li>
        )
      })}
    </ul>
  )
}
