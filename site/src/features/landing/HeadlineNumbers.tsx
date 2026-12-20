import { formatCount } from '../../components/layout/format'
import styles from './Landing.module.css'
import type { SummaryState } from './useSummary'

/** Samples, studies and countries from `summary.json` (counters animate later, #103). */
export function HeadlineNumbers({ state }: { state: SummaryState }) {
  if (state.status === 'unavailable') return null
  const summary = state.status === 'ready' ? state.summary : null
  const items = [
    { key: 'samples', label: 'samples', value: summary?.samples },
    { key: 'studies', label: 'studies', value: summary?.studies },
    { key: 'countries', label: 'countries', value: summary?.countries },
  ]
  return (
    <dl
      className={styles.numbers}
      aria-label="gutMAP in numbers"
      aria-busy={state.status === 'loading'}
    >
      {items.map(({ key, label, value }) => (
        <div key={key} className={styles.number} data-testid={`headline-${key}`}>
          <dt className={styles.numberLabel}>{label}</dt>
          <dd className={styles.numberValue}>{formatCount(value)}</dd>
        </div>
      ))}
    </dl>
  )
}
