import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { formatCount } from '../../components/layout'
import { onSelectionSettled } from '../../components/layout/selectionSettled'
import { useDashboard } from '../../state'
import styles from './ExportBarContainer.module.css'

/** Length of the one selection-cue pulse; equals `--duration-cue` (ADR 0014). */
export const CUE_MS = 900

const loadModal = () => import('./ExportModal')
const ExportModal = lazy(loadModal)

const plural = (n: number, one: string, many: string) => `${formatCount(n)} ${n === 1 ? one : many}`

function prefersReducedMotion(): boolean {
  return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
}

/**
 * One calm pulse on the Download button when the selection settles on a new count (the same
 * change `SelectionAnnouncer` reads out): `data-cue="on"` for `CUE_MS`, which runs the ring
 * animation in CSS. A new change restarts it; nothing happens under reduced motion.
 */
function useSelectionCue(button: React.RefObject<HTMLButtonElement | null>) {
  useEffect(() => {
    const el = button.current
    if (!el) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const off = onSelectionSettled(() => {
      // No cue on "Nothing to download" or under reduced motion (checked now, not at mount).
      if (el.disabled || prefersReducedMotion()) return
      clearTimeout(timer)
      // Remove, reflow, set again: restarts a pulse that is still running.
      el.removeAttribute('data-cue')
      void el.offsetWidth
      el.setAttribute('data-cue', 'on')
      timer = setTimeout(() => el.removeAttribute('data-cue'), CUE_MS)
    })
    return () => {
      off()
      clearTimeout(timer)
      el.removeAttribute('data-cue')
    }
  }, [button])
}

/**
 * Sticky export bar (ADR 0014, sections 5–6): the selection in words and one primary Download
 * button carrying the count, which opens the download modal (#142). The modal is a lazy chunk,
 * fetched when the pointer or focus reaches the button.
 */
export function ExportBarContainer() {
  const { status, results } = useDashboard()
  const buttonRef = useRef<HTMLButtonElement>(null)
  const [openRequest, setOpenRequest] = useState(0)

  const ready = status === 'ready' && results != null
  const count = results?.selectedCount ?? 0
  const canDownload = ready && count > 0
  const empty = ready && count === 0
  useSelectionCue(buttonRef)

  const preload = () => void loadModal()
  const returnFocus = useCallback(() => buttonRef.current?.focus(), [])

  return (
    <>
      <section className={styles.bar} aria-label="Export" data-testid="export-bar">
        <div className={styles.inner}>
          <div className={styles.selection}>
            <p className={styles.count} data-testid="export-count">
              <strong>{formatCount(count)}</strong> {count === 1 ? 'sample' : 'samples'} selected
            </p>
            {results && (
              <p className={styles.meta}>
                {plural(results.studyCount, 'study', 'studies')} ·{' '}
                {plural(results.countryCount, 'country', 'countries')}
              </p>
            )}
          </div>
          <button
            ref={buttonRef}
            type="button"
            className={empty ? `${styles.download} ${styles.empty}` : styles.download}
            disabled={!canDownload}
            aria-label={canDownload ? `Download ${formatCount(count)} samples` : undefined}
            aria-haspopup="dialog"
            onPointerEnter={preload}
            onFocus={preload}
            onClick={() => setOpenRequest((n) => n + 1)}
          >
            {empty ? (
              'Nothing to download'
            ) : (
              <>
                {/* The space keeps the visible text ("Download 5,000") inside the name. */}
                <span>Download</span>{' '}
                <span className={styles.dlCount}>
                  {ready ? formatCount(count) : formatCount(null)}
                </span>
                <span className={styles.arrow} aria-hidden="true">
                  →
                </span>
              </>
            )}
          </button>
        </div>
      </section>
      {openRequest > 0 && (
        <Suspense fallback={null}>
          <ExportModal openRequest={openRequest} onClose={returnFocus} />
        </Suspense>
      )}
    </>
  )
}
