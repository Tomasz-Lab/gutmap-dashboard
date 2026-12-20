import { useSyncExternalStore } from 'react'
import { formatCount } from '../../components/layout/format'
import type { CounterStore } from './counterStore'
import { formatTbp } from './format'
import styles from './Landing.module.css'

export interface HeadlineTotals {
  samples: number
  countries: number
  studies: number
  /** Bases sequenced; the counter is left out when unknown (no `landing.json`). */
  bases: number | null
}

const ITEMS = [
  { key: 'samples', label: 'Samples' },
  { key: 'countries', label: 'Countries' },
  { key: 'studies', label: 'Studies' },
  { key: 'bases', label: 'Bases sequenced' },
] as const

/**
 * Samples, countries, studies and bases sequenced, counted up in sync with the atlas intro
 * (#103). Screen readers get the final numbers as plain text; the moving numbers are hidden
 * from them. `totals` is `null` while `summary.json` loads; the block is not rendered at all
 * when the build has no `summary.json`.
 */
export function HeadlineNumbers({
  totals,
  store,
}: {
  totals: HeadlineTotals | null
  store: CounterStore
}) {
  const live = useSyncExternalStore(store.subscribe, store.get)
  const shown = totals && live ? live : totals
  const text = (key: (typeof ITEMS)[number]['key'], t: HeadlineTotals | null) => {
    if (!t) return formatCount(null)
    if (key === 'bases') return t.bases == null ? formatCount(null) : formatTbp(t.bases)
    return formatCount(Math.round(t[key]))
  }
  return (
    <dl
      className={styles.counters}
      aria-label="The collection at a glance"
      aria-busy={totals == null}
    >
      {ITEMS.filter(({ key }) => key !== 'bases' || totals?.bases != null).map(({ key, label }) => (
        <div key={key} data-testid={`headline-${key}`}>
          <dt>{label}</dt>
          <dd>
            <span aria-hidden="true">{text(key, shown)}</span>
            <span className={styles.srOnly}>{text(key, totals)}</span>
            {key === 'bases' && <small> Tbp</small>}
          </dd>
        </div>
      ))}
    </dl>
  )
}
