import { formatCount } from './format'
import styles from './SummaryCounters.module.css'

export interface SummaryCountersProps {
  /** Counts for the current selection; `null` while data are not loaded yet. */
  samples: number | null
  studies: number | null
  countries: number | null
  /** Samples in the whole dataset: shown as "of N" next to the samples when filtered. */
  totalSamples?: number | null
}

/** Row of headline numbers for the current selection, as on the landing (ADR 0014). */
export function SummaryCounters({
  samples,
  studies,
  countries,
  totalSamples,
}: SummaryCountersProps) {
  const filtered = samples != null && totalSamples != null && samples !== totalSamples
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
            <dd className={styles.value}>
              {formatCount(item.value)}
              {item.id === 'samples' && filtered && (
                <span className={styles.total} data-testid="counter-samples-total">
                  {' '}
                  of {formatCount(totalSamples)}
                </span>
              )}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
