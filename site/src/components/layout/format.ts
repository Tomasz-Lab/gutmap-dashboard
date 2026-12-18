const integer = new Intl.NumberFormat('en-US')

/** Placeholder shown while a number is not known yet (en dash). */
export const NOT_AVAILABLE = '\u2013'

/** Formats a count with thousands separators, or an en dash when it is not known yet. */
export function formatCount(value: number | null | undefined): string {
  return value == null ? NOT_AVAILABLE : integer.format(value)
}
