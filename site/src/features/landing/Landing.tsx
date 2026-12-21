import { useCallback, useEffect, useMemo, useState } from 'react'
import type { FilterState } from '../../engine'
import { resolveDataSource, type DataSource } from '../../state/dataSource'
import { AtlasFigure } from './AtlasFigure'
import type { SampleAtlas } from './atlas/engine'
import { buildAtlasModel, type CountryGeometry } from './atlas/model'
import type { IntroTotals } from './atlas/scene'
import { CountryIndex } from './CountryIndex'
import { createCounterStore, ZERO_TOTALS } from './counterStore'
import { createExploreOpener } from './explore'
import { HeadlineNumbers, type HeadlineTotals } from './HeadlineNumbers'
import styles from './Landing.module.css'
import { preloadDashboardData, whenIdle } from './preload'
import { openDashboard as defaultOpenDashboard, prefersReducedMotion } from './route'
import { StartExploringButton } from './StartExploringButton'
import { useSummary } from './useSummary'
import { Wordmark } from './Wordmark'

/** Country shapes shared with the dashboard's map (same file, so the browser caches it). */
const GEOMETRY_URL = `${import.meta.env.BASE_URL}geo/countries-110m.json`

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
  /** Defaults to the `prefers-reduced-motion` media query. */
  reducedMotion?: boolean
}

function useGeometry(
  enabled: boolean,
  onError: () => void,
  fetchFn?: typeof fetch,
): CountryGeometry | null {
  const [geo, setGeo] = useState<CountryGeometry | null>(null)
  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    ;(fetchFn ?? fetch)(GEOMETRY_URL)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        return res.json() as Promise<CountryGeometry>
      })
      .then(
        (g) => {
          if (!cancelled) setGeo(g)
        },
        (err: unknown) => {
          console.warn('gutMAP landing: map geometry not available', err)
          if (!cancelled) onError()
        },
      )
    return () => {
      cancelled = true
    }
  }, [enabled, onError, fetchFn])
  return geo
}

/**
 * The landing page at the site root (ADR 0010): the gutMAP "sample atlas" (ADR 0011). Left,
 * the wordmark, a short explanation, counters and Start exploring; right, "Fig. 1", an
 * interactive map of the samples with semantic zoom; below, "Table 1", every country as a
 * button.
 *
 * While it is shown, the dashboard data load in the background (worker), so "Start exploring"
 * and a map click open a ready dashboard (#105).
 */
export default function Landing({
  source: sourceProp,
  fetch: fetchFn,
  openDashboard = defaultOpenDashboard,
  preload = preloadDashboardData,
  reducedMotion: reducedProp,
}: LandingProps) {
  const [source] = useState(() => sourceProp ?? resolveDataSource())
  const [reducedMotion] = useState(() => reducedProp ?? prefersReducedMotion())
  // Counters start at zero when the intro will play, so they do not flash the final numbers.
  const [counters] = useState(() => createCounterStore(reducedMotion ? null : ZERO_TOTALS))
  const [emphasis, setEmphasis] = useState(false)
  useEffect(() => whenIdle(() => preload(source)), [preload, source])

  // Every way into the dashboard goes through one opener: the sheen first (#173), then one
  // navigation, however often it is clicked.
  // The engine, once drawn: a click plays its sheen. (Set once per figure, so the opener below
  // is rebuilt only when the figure mounts.)
  const [atlas, onAtlas] = useState<SampleAtlas | null>(null)
  const opener = useMemo(
    () =>
      createExploreOpener({
        open: openDashboard,
        sheen: (from) => atlas?.sheen(from) ?? null,
        reducedMotion,
      }),
    [openDashboard, reducedMotion, atlas],
  )
  useEffect(() => {
    const reset = () => opener.reset()
    window.addEventListener('popstate', reset)
    return () => window.removeEventListener('popstate', reset)
  }, [opener])
  const openFromFigure = useCallback(
    (filters?: FilterState) => opener.open(filters, 'selection'),
    [opener],
  )
  const openFromIndex = useCallback((filters: FilterState) => opener.open(filters, null), [opener])

  const content = useSummary(source, fetchFn)
  const landing = content.status === 'loading' ? null : content.landing
  const summary = content.status === 'ready' ? content.summary : null
  const showFinal = useCallback(() => counters.set(null), [counters])
  const geo = useGeometry(landing != null, showFinal, fetchFn)
  const model = useMemo(
    () => (geo && landing ? buildAtlasModel(geo, landing, summary) : null),
    [geo, landing, summary],
  )
  // Without the atlas (no landing.json) the counters show the final numbers at once.
  useEffect(() => {
    if (content.status !== 'loading' && !content.landing) counters.set(null)
  }, [content, counters])
  const onIntro = useCallback((t: IntroTotals | null) => counters.set(t), [counters])

  const totals: HeadlineTotals | null = summary && {
    samples: summary.samples,
    countries: summary.countries,
    studies: summary.studies,
    bases: landing?.bases ?? null,
  }
  const source_ = summary?.source ?? landing?.source

  return (
    <main className={styles.landing} data-testid="landing">
      <div className={styles.column}>
        <p className={styles.kicker}>Human gut metagenome atlas</p>
        <Wordmark />
        <div className={styles.rule} aria-hidden="true">
          <i />
        </div>
        <p className={styles.lede}>
          gutMAP collects public human gut metagenomes and processes every sample with one uniform
          pipeline, so samples from different studies can be compared directly. Filter by country,
          age, health status and lifestyle, then export the selection with its metadata.
        </p>
        {content.status !== 'unavailable' && <HeadlineNumbers totals={totals} store={counters} />}
        <StartExploringButton onClick={() => opener.open()} onEmphasis={setEmphasis} />
        {source_ === 'synthetic' && (
          <p className={styles.note}>
            Demo data (synthetic). The numbers and accessions are placeholders, not the real gutMAP
            collection.
          </p>
        )}
      </div>
      <div className={styles.atlas} data-testid="hero-map">
        <section className={styles.figureCell} aria-label="Sample atlas">
          {model && (
            <AtlasFigure
              model={model}
              reducedMotion={reducedMotion}
              emphasis={emphasis}
              onIntro={onIntro}
              onAtlas={onAtlas}
              openDashboard={openFromFigure}
            />
          )}
        </section>
        {summary && summary.per_country.length > 0 && (
          <CountryIndex
            countries={summary.per_country}
            unknownCountrySamples={summary.unknown_country_samples}
            onSelect={openFromIndex}
          />
        )}
      </div>
    </main>
  )
}
