import { useEffect, useRef, useState } from 'react'
import { ANNOUNCE_DELAY_MS, selectionMessage } from './format'

type SettledListener = (selected: number) => void
const settledListeners = new Set<SettledListener>()

/**
 * Called with the new count each time the announcer announces a settled change of the selection
 * (after the user pauses; never for the count at load). The Download button's cue listens to it
 * (ADR 0014, section 6), so both fire on the same change without a second live region.
 */
export function onSelectionSettled(listener: SettledListener): () => void {
  settledListeners.add(listener)
  return () => {
    settledListeners.delete(listener)
  }
}

export interface SelectionAnnouncerProps {
  /** Samples in the current selection; `null` while data are not loaded. */
  selected: number | null
  /** Samples in the whole dataset, for "… of N". */
  total: number | null
  delayMs?: number
}

/**
 * Visually hidden live region that tells screen reader users how many samples are selected after
 * the filters change. Polite and debounced, so dragging a slider or typing in a search box gives
 * one announcement when the user pauses, not one per step. The region is always mounted (and
 * starts empty) so assistive tech picks up its first change; the count at load is not announced.
 */
export function SelectionAnnouncer({
  selected,
  total,
  delayMs = ANNOUNCE_DELAY_MS,
}: SelectionAnnouncerProps) {
  const [message, setMessage] = useState('')
  // The last count announced (or loaded): a change that settles back on it is no change.
  const settled = useRef<number | null>(null)

  useEffect(() => {
    if (selected == null) return
    if (settled.current === null) {
      settled.current = selected
      return
    }
    const timer = setTimeout(() => {
      setMessage(selectionMessage(selected, total))
      if (selected === settled.current) return
      settled.current = selected
      for (const listener of settledListeners) listener(selected)
    }, delayMs)
    return () => clearTimeout(timer)
  }, [selected, total, delayMs])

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
