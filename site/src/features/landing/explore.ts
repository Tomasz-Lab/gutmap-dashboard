// The landing's way into the dashboard (#173): play the atlas sheen, then open the dashboard
// (whose own switch runs in a View Transition, route.ts). One navigation per visit: a double
// click, a second Enter or a click during the sheen does nothing until the landing is shown
// again (`reset`, on back/forward).
import type { FilterState } from '../../engine'
import type { SheenFrom } from './atlas/engine'

export interface ExploreOpenerOptions {
  /** Opens the dashboard (`openDashboard` from route.ts). */
  open: (filters?: FilterState) => void
  /**
   * Plays the sheen and resolves when it has ended; `null` when there is nothing to play
   * (no atlas yet, or no figure). Not called under reduced motion.
   */
  sheen: (from: SheenFrom) => Promise<void> | null
  reducedMotion: boolean
}

export interface ExploreOpener {
  /**
   * Opens the dashboard with `filters`. `from` says where the sheen starts; `null` opens
   * without one (Table 1, below the figure).
   */
  open: (filters?: FilterState, from?: SheenFrom | null) => void
  /** Allows the next navigation again (the landing is shown again). */
  reset: () => void
  /** True from the first call until `reset`. */
  readonly busy: boolean
}

export function createExploreOpener({
  open,
  sheen,
  reducedMotion,
}: ExploreOpenerOptions): ExploreOpener {
  let busy = false
  return {
    open(filters, from = 'left') {
      if (busy) return
      busy = true
      const go = () => (filters === undefined ? open() : open(filters))
      const playing = reducedMotion || from === null ? null : sheen(from)
      if (!playing) {
        go()
        return
      }
      void playing.then(go, go)
    },
    reset() {
      busy = false
    },
    get busy() {
      return busy
    },
  }
}
