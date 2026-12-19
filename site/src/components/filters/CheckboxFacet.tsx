import { useId } from 'react'
import { formatCount } from '../layout/format'
import { UNKNOWN, toggleValue, unknownLast } from './options'
import styles from './CheckboxFacet.module.css'

export interface FacetOption {
  /** Value stored in the filter (`FilterState` set values). */
  value: string
  /** Display text; defaults to `value`. */
  label?: string
  /** Samples this option would give under the other active filters (engine `facets`). */
  count: number
}

export interface CheckboxFacetProps {
  /** Field name shown as the group legend. */
  label: string
  options: readonly FacetOption[]
  /** Selected values; `[]` means no filter. */
  selected: readonly string[]
  onChange: (values: string[]) => void
}

/**
 * A set filter as a list of checkboxes (OR within the field). Each option shows its count,
 * options with 0 stay visible but dimmed, `unknown` is always last and muted.
 * "only" selects just that option.
 */
export function CheckboxFacet({ label, options, selected, onChange }: CheckboxFacetProps) {
  const id = useId()
  const selectedSet = new Set(selected)
  return (
    <fieldset className={styles.facet}>
      <legend className={styles.legend}>{label}</legend>
      <ul className={styles.list}>
        {unknownLast(options).map((option, i) => {
          const text = option.label ?? option.value
          const inputId = `${id}-${i}`
          const classes = [
            styles.option,
            option.value === UNKNOWN ? styles.unknown : '',
            option.count === 0 ? styles.empty : '',
          ]
            .filter(Boolean)
            .join(' ')
          return (
            <li key={option.value} className={classes}>
              <input
                id={inputId}
                type="checkbox"
                className={styles.checkbox}
                checked={selectedSet.has(option.value)}
                onChange={() => onChange(toggleValue(selected, option.value))}
              />
              <label htmlFor={inputId} className={styles.label}>
                {text}
              </label>
              <button
                type="button"
                className={styles.only}
                aria-label={`Only ${text}`}
                onClick={() => onChange([option.value])}
              >
                only
              </button>
              <span className={styles.count}>{formatCount(option.count)}</span>
            </li>
          )
        })}
      </ul>
    </fieldset>
  )
}
