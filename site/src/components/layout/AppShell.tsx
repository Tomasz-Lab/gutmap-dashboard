import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Button } from './Button'
import styles from './AppShell.module.css'

export const FILTER_DRAWER_ID = 'filter-drawer'

export interface AppShellProps {
  /** Page banner, usually `<Header />`. */
  header: ReactNode
  /** Summary row above the main content, usually `<SummaryCounters />`. */
  counters?: ReactNode
  /** Left column content, usually `<FilterPanel />`. Becomes a drawer below 64rem. */
  filters: ReactNode
  /** Sticky bar at the bottom, usually `<ExportBarContainer />`. */
  exportBar?: ReactNode
  /** Page footer content. */
  footer?: ReactNode
  /** Main column: map, plots and table. */
  children: ReactNode
}

/**
 * Page layout: header, filter column (left), counters + main column (right), sticky
 * export bar and footer. Owns the open/closed state of the filter drawer used on
 * narrow screens; on wide screens the filter column is always visible.
 */
export function AppShell({
  header,
  counters,
  filters,
  exportBar,
  footer,
  children,
}: AppShellProps) {
  const [drawerOpen, setDrawerOpen] = useState(false)
  const toggleRef = useRef<HTMLButtonElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const wasOpen = useRef(false)

  // Move focus into the drawer when it opens and back to the toggle when it closes.
  useEffect(() => {
    if (drawerOpen) closeRef.current?.focus()
    else if (wasOpen.current) toggleRef.current?.focus()
    wasOpen.current = drawerOpen
  }, [drawerOpen])

  useEffect(() => {
    if (!drawerOpen) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDrawerOpen(false)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [drawerOpen])

  return (
    <div className={styles.shell}>
      <a className={styles.skipLink} href="#main">
        Skip to results
      </a>
      {header}
      <div className={styles.frame}>
        <aside
          id={FILTER_DRAWER_ID}
          className={styles.sidebar}
          aria-label="Filters"
          data-open={drawerOpen}
          data-testid="filter-drawer"
        >
          <div className={styles.drawerHead}>
            <Button
              ref={closeRef}
              variant="ghost"
              size="sm"
              onClick={() => setDrawerOpen(false)}
              aria-label="Close filters"
            >
              Close
            </Button>
          </div>
          {filters}
        </aside>
        <div
          className={styles.backdrop}
          data-open={drawerOpen}
          aria-hidden="true"
          onClick={() => setDrawerOpen(false)}
        />
        <div className={styles.content}>
          <div className={styles.toolbar}>
            <Button
              ref={toggleRef}
              className={styles.drawerToggle}
              aria-expanded={drawerOpen}
              aria-controls={FILTER_DRAWER_ID}
              onClick={() => setDrawerOpen((open) => !open)}
              data-testid="filter-drawer-toggle"
            >
              <svg className={styles.icon} viewBox="0 0 16 16" aria-hidden="true">
                <path d="M2 4h12M4.5 8h7M7 12h2" />
              </svg>
              Filters
            </Button>
          </div>
          {counters}
          <main id="main" className={styles.main} tabIndex={-1}>
            {children}
          </main>
        </div>
      </div>
      {exportBar}
      {footer != null && <footer className={styles.footer}>{footer}</footer>}
    </div>
  )
}
