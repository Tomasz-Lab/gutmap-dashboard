/** Pure helpers shared by the set-filter widgets (checkbox facets, multi-select). */

/** The categorical value that means "missing" in every column (data contract). */
export const UNKNOWN = 'unknown'

/** Copy of `items` with every `unknown` entry moved to the end; order is otherwise kept. */
export function unknownLast<T extends { value: string }>(items: readonly T[]): T[] {
  const known = items.filter((o) => o.value !== UNKNOWN)
  const unknown = items.filter((o) => o.value === UNKNOWN)
  return [...known, ...unknown]
}

/** Lower-cased, accent-free text for search ("Côte d'Ivoire" -> "cote d'ivoire"). */
export function normalizeSearch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

/** True when every whitespace-separated term of `query` occurs in `haystack` (both normalised). */
export function matchesQuery(haystack: string, query: string): boolean {
  if (query === '') return true
  return query.split(/\s+/).every((term) => haystack.includes(term))
}

export type GroupState = 'none' | 'some' | 'all'

/** How many of `values` are in `selected`: none, some (indeterminate) or all. */
export function groupState(values: readonly string[], selected: ReadonlySet<string>): GroupState {
  let n = 0
  for (const v of values) if (selected.has(v)) n++
  if (n === 0) return 'none'
  return n === values.length ? 'all' : 'some'
}

/** `selected` with `value` added or removed (keeps the original order, appends new values). */
export function toggleValue(selected: readonly string[], value: string): string[] {
  return selected.includes(value) ? selected.filter((v) => v !== value) : [...selected, value]
}

/**
 * Toggles a whole group: when every value is already selected they are all removed,
 * otherwise the missing ones are added.
 */
export function toggleGroup(selected: readonly string[], values: readonly string[]): string[] {
  const set = new Set(selected)
  if (groupState(values, set) === 'all') {
    const drop = new Set(values)
    return selected.filter((v) => !drop.has(v))
  }
  return [...selected, ...values.filter((v) => !set.has(v))]
}
