import { formatCount } from './format'
import styles from './SummaryCounters.module.css'

export interface SummaryCountersProps {
  /** Counts for the current selection; `null` while data are not loaded yet. */
  samples: number | null
  studies: number | null
  countries: number | null
}

/** Row of headline numbers for the current selection. */
export function SummaryCounters({ samples, studies, countries }: SummaryCountersProps) {
  const items = [
    { id: 'samples', label: 'Samples', value: samples },
    { id: 'studies', label: 'Studies', value: studies },
    { id: 'countries', label: 'Countries', value: countries },
  ]
  return (
    <section className={styles.counters} aria-label="Summary" data-testid="summary-counters">
      <dl className={styles.list}>
        {items.map((item) => (
          <div key={item.id} className={styles.item} data-testid={`counter-${item.id}`}>
            <dt className={styles.label}>{item.label}</dt>
            <dd className={styles.value}>{formatCount(item.value)}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
