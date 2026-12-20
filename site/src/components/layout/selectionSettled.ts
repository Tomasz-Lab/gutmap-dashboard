// The settled change of the selection, as `SelectionAnnouncer` announces it: after the user
// pauses, never for the count at load, and only when the count really changed. The Download
// button's cue listens to it (ADR 0014, section 6), so both react to the same change and there
// is no second live region.

type SettledListener = (selected: number) => void

const listeners = new Set<SettledListener>()

/** Calls `listener` with the new count on each settled change; returns the unsubscribe. */
export function onSelectionSettled(listener: SettledListener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Called by `SelectionAnnouncer` when it announces a new count. */
export function emitSelectionSettled(selected: number) {
  for (const listener of listeners) listener(selected)
}
