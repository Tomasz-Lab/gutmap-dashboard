import { useState } from 'react'
import { resolveDataSource, type DataSource } from '../../state/dataSource'
import { HeadlineNumbers } from './HeadlineNumbers'
import { HeroMap } from './HeroMap'
import styles from './Landing.module.css'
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
}

/**
 * The landing page at the site root (ADR 0010, spec "Landing page"). A plain skeleton: each
 * slot is filled by a later Phase 7 task (wordmark #100, map #102, counters #103, CTA #104).
 *
 * TODO(#105): start loading the dashboard data (worker) here in the background and hand the
 * loaded client to the dashboard, so "Start exploring" opens a ready dashboard.
 */
export default function Landing({
  source: sourceProp,
  fetch: fetchFn,
  openDashboard = defaultOpenDashboard,
}: LandingProps) {
  const [source] = useState(() => sourceProp ?? resolveDataSource())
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
