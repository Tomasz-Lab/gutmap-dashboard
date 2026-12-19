import type { Chip } from './model'
import styles from './ActiveFilterChips.module.css'

export interface ActiveFilterChipsProps {
  chips: readonly Chip[]
  onRemove: (chip: Chip) => void
}

/** Removable chips for every active filter value or range (nothing when no filter is set). */
export function ActiveFilterChips({ chips, onRemove }: ActiveFilterChipsProps) {
  if (chips.length === 0) return null
  return (
    <ul className={styles.chips} aria-label="Active filters" data-testid="active-filters">
      {chips.map((chip) => (
        <li key={chip.key} className={styles.chip}>
          <span className={styles.text} title={chip.label}>
            {chip.label}
          </span>
          <button
            type="button"
            className={styles.remove}
            onClick={() => onRemove(chip)}
            aria-label={`Remove filter ${chip.label}`}
          >
            <svg viewBox="0 0 12 12" aria-hidden="true">
              <path d="M3 3l6 6M9 3l-6 6" />
            </svg>
          </button>
        </li>
      ))}
    </ul>
  )
}
