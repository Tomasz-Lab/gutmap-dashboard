import { useEffect, useState } from 'react'
import { resolveDataSource, type DataSource } from '../../state/dataSource'
import { HeadlineNumbers } from './HeadlineNumbers'
import { HeroMap } from './HeroMap'
import styles from './Landing.module.css'
import { preloadDashboardData, whenIdle } from './preload'
import { openDashboard as defaultOpenDashboard } from './route'
import { StartExploringButton } from './StartExploringButton'
import { useSummary } from './useSummary'
import { Wordmark } from './Wordmark'

export interface LandingProps {
  /** Data location; defaults to `resolveDataSource()` (the same as the dashboard's worker). */
  source?: DataSource
  /** Injected in tests. */
  fetch?: typeof fetch
  /** Opens the dashboard; defaults to `openDashboard` from `route.ts`. */
  openDashboard?: typeof defaultOpenDashboard
  /**
   * Starts loading the dashboard data in the background once the page is idle; defaults to
   * the shared worker client the dashboard reuses on entry (#105). Tests pass a fake.
   */
  preload?: (source: DataSource) => void
}

/**
 * The landing page at the site root (ADR 0010, spec "Landing page"). A plain skeleton: each
 * slot is filled by a later Phase 7 task (wordmark #100, map #102, counters #103, CTA #104).
 *
 * While it is shown, the dashboard data load in the background (worker), so "Start exploring"
 * and a map click open a ready dashboard (#105).
 */
export default function Landing({
  source: sourceProp,
  fetch: fetchFn,
  openDashboard = defaultOpenDashboard,
  preload = preloadDashboardData,
}: LandingProps) {
  const [source] = useState(() => sourceProp ?? resolveDataSource())
  useEffect(() => whenIdle(() => preload(source)), [preload, source])
  const summary = useSummary(source, fetchFn)
  return (
    <main className={styles.landing} data-testid="landing">
      <Wordmark />
      <p className={styles.tagline}>
        Uniformly processed human gut metagenomes, ready to filter and export.
      </p>
      <HeadlineNumbers state={summary} />
      <HeroMap
        countries={summary.status === 'ready' ? summary.summary.per_country : null}
        onSelect={openDashboard}
      />
      <StartExploringButton onClick={() => openDashboard()} />
      {summary.status === 'ready' && summary.summary.source === 'synthetic' && (
        <p className={styles.note}>Showing synthetic demo data.</p>
      )}
    </main>
  )
}
