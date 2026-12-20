// The intro's running totals, shared by the atlas (writer) and the counters (reader) without
// re-rendering the whole landing on every animation frame.
import type { IntroTotals } from './atlas/scene'

export const ZERO_TOTALS: IntroTotals = { samples: 0, countries: 0, studies: 0, bases: 0 }

export interface CounterStore {
  /** Running totals while the intro plays; `null` = show the final numbers. */
  get: () => IntroTotals | null
  set: (value: IntroTotals | null) => void
  subscribe: (listener: () => void) => () => void
}

export function createCounterStore(initial: IntroTotals | null): CounterStore {
  let value = initial
  const listeners = new Set<() => void>()
  return {
    get: () => value,
    set: (next) => {
      if (next === value) return
      value = next
      listeners.forEach((l) => l())
    },
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}
