import { useEffect, useRef, useState } from 'react'
import { ANNOUNCE_DELAY_MS, selectionMessage, unchangedSelectionMessage } from './format'
import { emitSelectionSettled } from './selectionSettled'

export interface SelectionAnnouncerProps {
  /** Samples in the current selection; `null` while data are not loaded. */
  selected: number | null
  /** Samples in the whole dataset, for "… of N". */
  total: number | null
  /**
   * Changes on every new evaluation of the filters (e.g. the `results` object), so a filter
   * change that leaves the count as it was is announced too. Optional: without it only count
   * changes are announced.
   */
  revision?: unknown
  delayMs?: number
}

/**
 * Visually hidden live region that tells screen reader users how many samples are selected after
 * the filters change. Polite and debounced, so dragging a slider or typing in a search box gives
 * one announcement when the user pauses, not one per step. The region is always mounted (and
 * starts empty) so assistive tech picks up its first change; the count at load is not announced.
 * A change that leaves the count as it was says so ("Filters changed; still …"), but only a new
 * count is a settled change for the Download cue (`emitSelectionSettled`).
 */
export function SelectionAnnouncer({
  selected,
  total,
  revision,
  delayMs = ANNOUNCE_DELAY_MS,
}: SelectionAnnouncerProps) {
  const [message, setMessage] = useState('')
  // The last count announced (or loaded): a change that settles back on it is no change.
  const settled = useRef<number | null>(null)

  useEffect(() => {
    // Not loaded (or reloading): the next count is a new baseline, not a change.
    if (selected == null) {
      settled.current = null
      return
    }
    if (settled.current === null) {
      settled.current = selected
      return
    }
    const timer = setTimeout(() => {
      const changed = selected !== settled.current
      const next = changed
        ? selectionMessage(selected, total)
        : unchangedSelectionMessage(selected, total)
      // The same text twice is not read out again: a trailing no-break space makes it new.
      setMessage((previous) => (previous === next ? `${next}\u00a0` : next))
      if (!changed) return
      settled.current = selected
      emitSelectionSettled(selected)
    }, delayMs)
    return () => clearTimeout(timer)
  }, [selected, total, revision, delayMs])

  return (
    <div
      className="visually-hidden"
      role="status"
      aria-live="polite"
      aria-atomic="true"
      data-testid="selection-announcer"
    >
      {message}
    </div>
  )
}
