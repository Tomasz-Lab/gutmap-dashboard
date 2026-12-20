const integer = new Intl.NumberFormat('en-US')

/** Placeholder shown while a number is not known yet (en dash). */
export const NOT_AVAILABLE = '\u2013'

/** Formats a count with thousands separators, or an en dash when it is not known yet. */
export function formatCount(value: number | null | undefined): string {
  return value == null ? NOT_AVAILABLE : integer.format(value)
}

/** Quiet time after the last change before the new count is announced. */
export const ANNOUNCE_DELAY_MS = 600

/** Message read out for a selection size, e.g. "1,234 of 5,000 samples selected". */
export function selectionMessage(selected: number, total: number | null): string {
  const noun = (total ?? selected) === 1 ? 'sample' : 'samples'
  return total == null
    ? `${formatCount(selected)} ${noun} selected`
    : `${formatCount(selected)} of ${formatCount(total)} ${noun} selected`
}

/** Message read out when the filters changed but the count did not, e.g. "Filters changed; still 1,234 of 5,000 samples selected". */
export function unchangedSelectionMessage(selected: number, total: number | null): string {
  return `Filters changed; still ${selectionMessage(selected, total)}`
}
