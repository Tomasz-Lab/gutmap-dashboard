import { useLayoutEffect, useRef } from 'react'
import { FILTERS_HEADING_ID } from '../../components/layout'
import type { Chip } from './model'
import styles from './ActiveFilterChips.module.css'

export interface ActiveFilterChipsProps {
  chips: readonly Chip[]
  onRemove: (chip: Chip) => void
}

/**
 * Removable chips for every active filter value or range (nothing when no filter is set). After a
 * removal, focus moves to the neighbouring chip, or to the "Filters" heading after the last one.
 */
export function ActiveFilterChips({ chips, onRemove }: ActiveFilterChipsProps) {
  const listRef = useRef<HTMLUListElement>(null)
  // Index of the chip removed by the user: focus goes to the chip now at that place (or the
  // last one), so keyboard users are not dropped back to the top of the page.
  const removedAt = useRef<number | null>(null)

  useLayoutEffect(() => {
    const index = removedAt.current
    if (index === null) return
    removedAt.current = null
    const buttons = listRef.current?.querySelectorAll<HTMLButtonElement>('button')
    if (buttons && buttons.length > 0) buttons[Math.min(index, buttons.length - 1)]!.focus()
    else document.getElementById(FILTERS_HEADING_ID)?.focus()
  }, [chips])

  if (chips.length === 0) return null
  return (
    <ul
      ref={listRef}
      className={styles.chips}
      aria-label="Active filters"
      data-testid="active-filters"
    >
      {chips.map((chip, i) => (
        <li key={chip.key} className={styles.chip}>
          <span className={styles.text} title={chip.label}>
            {chip.label}
          </span>
          <button
            type="button"
            className={styles.remove}
            onClick={() => {
              removedAt.current = i
              onRemove(chip)
            }}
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
