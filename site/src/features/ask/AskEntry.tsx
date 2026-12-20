import { lazy, Suspense, useState } from 'react'
import { Button } from '../../components/layout'
import { askModelKind } from './entry'
import styles from './AskEntry.module.css'

/** The Ask panel and everything it needs (intent language, fake model): a lazy chunk. */
const AskPanel = lazy(() => import('./AskPanel'))

export const ASK_PANEL_ID = 'ask-panel'

/**
 * The Ask toggle at the top of the filter column (spec "Ask mode"). Nothing of Ask is loaded
 * before the first click; after it, the panel stays mounted (hidden when collapsed) so the
 * conversation and a loaded model are kept. Renders nothing when no model is offered.
 */
export function AskEntry() {
  const [kind] = useState(() =>
    typeof window === 'undefined' ? null : askModelKind(window.location.search),
  )
  const [open, setOpen] = useState(false)
  const [mounted, setMounted] = useState(false)
  if (!kind) return null
  return (
    <section className={styles.entry} aria-label="Ask">
      <Button
        className={styles.toggle}
        variant={open ? 'secondary' : 'primary'}
        aria-expanded={open}
        aria-controls={ASK_PANEL_ID}
        onClick={() => {
          setMounted(true)
          setOpen((o) => !o)
        }}
        data-testid="ask-toggle"
      >
        <svg className={styles.icon} viewBox="0 0 16 16" aria-hidden="true">
          <path d="M2.5 3.5h11v7h-6l-3 2.5v-2.5h-2z" />
        </svg>
        {open ? 'Hide Ask' : 'Ask in plain English'}
      </Button>
      {mounted && (
        <div id={ASK_PANEL_ID} hidden={!open}>
          <Suspense fallback={<p className={styles.loading}>Loading Ask…</p>}>
            <AskPanel kind={kind} visible={open} />
          </Suspense>
        </div>
      )}
    </section>
  )
}
