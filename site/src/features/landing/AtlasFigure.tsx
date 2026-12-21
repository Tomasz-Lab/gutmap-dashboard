import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { formatCount } from '../../components/layout/format'
import type { FilterState } from '../../engine'
import { createSampleAtlas, type Hit, type Level, type SampleAtlas } from './atlas/engine'
import type { AtlasModel } from './atlas/model'
import { HEALTH_CATEGORIES, VIRIDIS } from './atlas/palette'
import type { IntroTotals, Scene } from './atlas/scene'
import { countryFilters, dashboardUrl } from './route'
import styles from './Landing.module.css'

export interface AtlasFigureProps {
  model: AtlasModel
  reducedMotion: boolean
  /** "Start exploring" is hovered or focused. */
  emphasis: boolean
  /** Running intro totals for the counters (`null` = final). */
  onIntro: (totals: IntroTotals | null) => void
  /** The engine once its first frame is drawn, `null` when it is gone (for the sheen). */
  onAtlas?: (atlas: SampleAtlas | null) => void
  openDashboard: (filters?: FilterState) => void
}

const studyFilters = (accession: string): FilterState => ({
  study_accession: { kind: 'set', values: [accession] },
})

const CAPTIONS = [
  'Samples per country, shown as cell density and colour.',
  'Studies as colonies; colony area ∝ number of samples.',
  'One cell = one sample, coloured by health status.',
]
const LEVELS = ['Countries', 'Studies', 'Samples'] as const

function HealthBar({ counts }: { counts: number[] }) {
  const total = counts.reduce((a, b) => a + b, 0)
  const pct = (n: number) => (total ? (100 * n) / total : 0)
  const parts = counts.map((n, c) => ({ n, c })).filter(({ n }) => n > 0)
  return (
    <>
      <div className={styles.bar} role="img" aria-label="Health status">
        {parts.map(({ n, c }) => (
          <i
            key={c}
            style={{ '--c': HEALTH_CATEGORIES[c]!.color, width: `${pct(n)}%` } as CSSProperties}
          />
        ))}
      </div>
      <p className={styles.hint}>
        {parts
          .slice(0, 4)
          .map(
            ({ n, c }) =>
              `${HEALTH_CATEGORIES[c]!.label} ${pct(n) < 1 ? '<1' : Math.round(pct(n))}%`,
          )
          .join(' · ')}
      </p>
    </>
  )
}

/** A real link (new tab works) that opens the dashboard in place on a plain click. */
function OpenLink({
  filters,
  open,
  children,
}: {
  filters: FilterState
  open: (filters: FilterState) => void
  children: ReactNode
}) {
  return (
    <a
      className={styles.open}
      href={dashboardUrl(filters)}
      onClick={(e) => {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
        e.preventDefault()
        open(filters)
      }}
    >
      {children} <span aria-hidden="true">→</span>
    </a>
  )
}

function filtersOf(hit: Hit, model: AtlasModel, scene: Scene): FilterState {
  if (hit.type === 'country') return countryFilters(model.countries[hit.id]!.iso3)
  const s = hit.type === 'colony' ? scene.colonies[hit.id]!.s : model.points.study[hit.id]!
  return studyFilters(model.studies[s]!.accession)
}

const sexText = (sex: string) => (sex === 'unknown' ? 'sex unknown' : sex)
const ageText = (age: number | null) => (age == null ? 'age unknown' : `${age} y`)

function HoverCard({ hit, model, scene }: { hit: Hit; model: AtlasModel; scene: Scene }) {
  if (hit.type === 'country') {
    const c = model.countries[hit.id]!
    return c.samples ? (
      <>
        <b>{c.name}</b>
        <br />
        {formatCount(c.samples)} samples · {c.studies.length}{' '}
        {c.studies.length === 1 ? 'study' : 'studies'}
        <br />
        <span className={styles.subtle}>Click to zoom to its studies</span>
      </>
    ) : (
      <>
        <b>{c.name}</b>
        <br />
        <span className={styles.subtle}>No samples in this release</span>
      </>
    )
  }
  if (hit.type === 'colony') {
    const col = scene.colonies[hit.id]!
    const st = model.studies[col.s]!
    return (
      <>
        <span className={styles.mono}>{st.accession}</span> · {st.title}
        <br />
        {formatCount(col.samples)} samples in {model.countries[col.k]!.name}
        <br />
        <span className={styles.subtle}>Click to inspect · zoom in for samples</span>
      </>
    )
  }
  const i = hit.id
  const p = model.points
  const col = scene.colonies[scene.cells.colony[i]!]!
  return (
    <>
      <span className={styles.mono}>{p.run[i]}</span>
      <br />
      {model.studies[p.study[i]!]!.accession} · {model.countries[col.k]!.name}
      <br />
      <span
        className={styles.swatch}
        style={{ '--c': HEALTH_CATEGORIES[p.category[i]!]!.color } as CSSProperties}
      />
      {p.label[i]} · {sexText(p.sex[i]!)} · {ageText(p.age[i] ?? null)}
    </>
  )
}

function Inspector({
  hit,
  model,
  scene,
  atlas,
  open,
  onClose,
}: {
  hit: Hit
  model: AtlasModel
  scene: Scene
  atlas: SampleAtlas
  open: (filters: FilterState) => void
  onClose: () => void
}) {
  let body: ReactNode
  if (hit.type === 'country') {
    const c = model.countries[hit.id]!
    body = (
      <>
        <span className={styles.kicker2}>Country · {c.continent || '–'}</span>
        <h2>{c.name}</h2>
        {c.samples ? (
          <>
            <dl>
              <dt>Samples</dt>
              <dd>{formatCount(c.samples)}</dd>
              <dt>Studies</dt>
              <dd>{c.studies.length}</dd>
            </dl>
            <HealthBar counts={c.health} />
            <ul className={styles.studyList} aria-label={`Largest studies in ${c.name}`}>
              {c.studies.slice(0, 5).map(({ study, samples }) => (
                <li key={study}>
                  <button type="button" onClick={() => atlas.selectColony(hit.id, study)}>
                    <span>{model.studies[study]!.accession}</span>
                    <span>{formatCount(samples)}</span>
                  </button>
                </li>
              ))}
            </ul>
            <OpenLink filters={countryFilters(c.iso3)} open={open}>
              Open {c.name} in dashboard
            </OpenLink>
          </>
        ) : (
          <p className={styles.hint}>No samples from this country in the current release.</p>
        )}
      </>
    )
  } else if (hit.type === 'colony') {
    const col = scene.colonies[hit.id]!
    const st = model.studies[col.s]!
    const country = model.countries[col.k]!
    body = (
      <>
        <span className={styles.kicker2}>Study · BioProject</span>
        <h2 className={styles.mono}>{st.accession}</h2>
        <p className={styles.hint}>{st.title}</p>
        <dl>
          <dt>Samples here</dt>
          <dd>
            {formatCount(col.samples)} <span className={styles.subtle}>({country.name})</span>
          </dd>
          <dt>Samples total</dt>
          <dd>{formatCount(st.samples)}</dd>
          <dt>Published</dt>
          <dd>{st.pub_year ?? 'not reported'}</dd>
          <dt>PMID</dt>
          <dd className={styles.mono}>{st.pmid ?? '–'}</dd>
        </dl>
        <HealthBar counts={st.countryCategories.get(country.iso3) ?? st.categories} />
        <OpenLink filters={studyFilters(st.accession)} open={open}>
          Open study in dashboard
        </OpenLink>
      </>
    )
  } else {
    const i = hit.id
    const p = model.points
    const st = model.studies[p.study[i]!]!
    const col = scene.colonies[scene.cells.colony[i]!]!
    body = (
      <>
        <span className={styles.kicker2}>Sample · run</span>
        <h2 className={styles.mono}>{p.run[i]}</h2>
        <dl>
          <dt>Study</dt>
          <dd className={styles.mono}>{st.accession}</dd>
          <dt>Country</dt>
          <dd>{model.countries[col.k]!.name}</dd>
          <dt>Age</dt>
          <dd>{p.age[i] == null ? 'unknown' : `${p.age[i]} y`}</dd>
          <dt>Sex</dt>
          <dd>{p.sex[i]}</dd>
          <dt>Health</dt>
          <dd>{p.label[i]}</dd>
        </dl>
        <OpenLink filters={studyFilters(st.accession)} open={open}>
          Open its study in dashboard
        </OpenLink>
      </>
    )
  }
  return (
    <aside className={styles.inspector} aria-label="Selection">
      <button type="button" className={styles.close} aria-label="Close" onClick={onClose}>
        ×
      </button>
      {body}
      <p className={styles.hint}>Click it again or press Enter on the map to open.</p>
    </aside>
  )
}

function selectionName(hit: Hit, model: AtlasModel, scene: Scene) {
  if (hit.type === 'country') return model.countries[hit.id]!.name
  if (hit.type === 'colony') {
    const col = scene.colonies[hit.id]!
    return `Study ${model.studies[col.s]!.accession} in ${model.countries[col.k]!.name}`
  }
  return `Sample ${model.points.run[hit.id]}`
}

/**
 * "Fig. 1": the sample atlas (ADR 0011). The canvas engine draws the plot; this component owns
 * the caption, zoom-level indicator, legend, controls, inspector, hover card and live region.
 */
export function AtlasFigure({
  model,
  reducedMotion,
  emphasis,
  onIntro,
  onAtlas,
  openDashboard,
}: AtlasFigureProps) {
  const rootRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const tipRef = useRef<HTMLDivElement>(null)
  const [atlas, setAtlas] = useState<SampleAtlas | null>(null)
  const [level, setLevel] = useState<Level>(0)
  const [introRunning, setIntroRunning] = useState(!reducedMotion)
  const [selected, setSelected] = useState<Hit | null>(null)
  const [hover, setHover] = useState<Hit | null>(null)
  const [announcement, setAnnouncement] = useState('')
  const onIntroRef = useRef(onIntro)
  const openRef = useRef(openDashboard)
  useEffect(() => {
    onIntroRef.current = onIntro
    openRef.current = openDashboard
  })

  useEffect(() => {
    const canvas = canvasRef.current
    const root = rootRef.current
    if (!canvas || !root) return
    let hoverHit: Hit | null = null
    let engine: SampleAtlas | null = null
    const engineScene = () => engine!.scene
    engine = createSampleAtlas(canvas, model, {
      reducedMotion,
      onIntro: (totals) => {
        onIntroRef.current(totals)
        if (!totals) setIntroRunning(false)
      },
      onLevel: setLevel,
      onReady: setAtlas,
      onSelect: (hit) => {
        setSelected(hit)
        if (hit) setAnnouncement(`${selectionName(hit, model, engineScene())} selected.`)
      },
      onOpen: (hit) => openRef.current(filtersOf(hit, model, engineScene())),
      onHover: (hit, x, y) => {
        if (hit?.type !== hoverHit?.type || hit?.id !== hoverHit?.id) {
          hoverHit = hit
          setHover(hit)
        }
        const tip = tipRef.current
        if (!tip || !hit) return
        const w = tip.offsetWidth
        const h = tip.offsetHeight
        const left = x + 16 + w > root.clientWidth - 8 ? x - w - 16 : x + 16
        const top = y + 16 + h > root.clientHeight - 8 ? y - h - 16 : y + 16
        tip.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`
      },
      onLayout: (scene) => {
        const { plot } = scene
        root.style.setProperty('--px', `${plot.x}px`)
        root.style.setProperty('--py', `${plot.y}px`)
        root.style.setProperty('--pw', `${plot.w}px`)
        root.style.setProperty('--ph', `${plot.h}px`)
      },
    })
    if (!engine) {
      onIntroRef.current(null)
      return
    }
    let timer = 0
    let first = true
    const ro =
      typeof ResizeObserver === 'function'
        ? new ResizeObserver(() => {
            if (first) {
              first = false
              return
            }
            window.clearTimeout(timer)
            timer = window.setTimeout(() => engine?.resize(), 150)
          })
        : null
    ro?.observe(canvas)
    return () => {
      ro?.disconnect()
      window.clearTimeout(timer)
      engine?.destroy()
      setAtlas(null)
    }
  }, [model, reducedMotion])

  useEffect(() => atlas?.setCtaHover(emphasis), [atlas, emphasis])
  useEffect(() => {
    onAtlas?.(atlas)
    return () => onAtlas?.(null)
  }, [atlas, onAtlas])

  const jumpOptions = useMemo(
    () =>
      model.countries
        .filter((c) => c.samples > 0)
        .sort((a, b) => b.samples - a.samples || a.name.localeCompare(b.name)),
    [model],
  )
  const ticks = [1, 10, 100, 1000, 10000].filter((v) => v <= model.maxSamples)
  const { intro } = atlas?.scene ?? { intro: null }

  let caption: string
  if (introRunning)
    caption =
      intro?.yearMin != null
        ? `Studies added in order of publication, ${intro.yearMin}–${intro.yearMax}.`
        : 'Studies added one by one.'
  else if (emphasis)
    caption = `All ${formatCount(model.totals.samples)} samples · ${model.totals.countries} countries · ${model.totals.studies} studies.`
  else if (level === 2 && model.capped)
    caption = `One cell = one sample (${formatCount(model.points.count)} of ${formatCount(model.totals.samples)} shown), coloured by health status.`
  else caption = CAPTIONS[level]!

  const unmapped = model.unknownCountrySamples
  const foot =
    'Natural Earth I projection; scale bar true at the equator. Scroll or use +/− to zoom, drag to pan. ' +
    (unmapped
      ? `${formatCount(unmapped)} sample${unmapped === 1 ? '' : 's'} with unknown country ${unmapped === 1 ? 'is' : 'are'} counted but not mapped. `
      : '') +
    (model.undrawnCountrySamples
      ? `${formatCount(model.undrawnCountrySamples)} from countries without a map shape are counted but not drawn. `
      : '') +
    (model.basesUnknownSamples
      ? `Bases sequenced leaves out ${formatCount(model.basesUnknownSamples)} run${model.basesUnknownSamples === 1 ? '' : 's'} without a base count. `
      : '') +
    (model.unknownStudySamples
      ? `${formatCount(model.unknownStudySamples)} with unknown study are counted but not drawn as colonies. `
      : '') +
    (model.capped
      ? `The sample level shows a stratified subset of ${formatCount(model.points.count)} runs; all counts are full counts. `
      : '') +
    'Original studies are credited by BioProject and PMID.'

  return (
    <div
      className={styles.figure}
      ref={rootRef}
      data-intro={!atlas ? 'pending' : introRunning ? 'running' : 'done'}
    >
      <canvas
        ref={canvasRef}
        className={styles.canvas}
        tabIndex={0}
        aria-label="Interactive sample atlas. Arrow keys pan, plus and minus zoom, 0 resets, Escape clears the selection, Enter opens the selection in the dashboard. Use the Go to country list or the country index below as alternatives."
      />
      <div className={styles.focusRing} aria-hidden="true" />
      {atlas && (
        <>
          <header className={styles.figHead}>
            <p className={styles.figTitle}>
              <b>Fig. 1</b> Geographic distribution of samples. <span>{caption}</span>
            </p>
            <ol className={styles.levels} aria-label="Zoom level">
              {LEVELS.map((name, i) => (
                <li
                  key={name}
                  className={i === level ? styles.levelOn : undefined}
                  aria-current={i === level ? 'step' : undefined}
                >
                  {name}
                </li>
              ))}
            </ol>
          </header>
          <div className={styles.legend} data-level={level >= 1 ? 'health' : 'count'}>
            <div className={styles.lgCount} aria-hidden={level >= 1}>
              <span className={styles.lgTitle}>Samples per country</span>
              <span
                className={styles.lgRamp}
                style={
                  { '--ramp': `linear-gradient(90deg, ${VIRIDIS.join(', ')})` } as CSSProperties
                }
              />
              <span className={styles.lgTicks}>
                {ticks.map((v) => (
                  <span
                    key={v}
                    style={{ left: `${(Math.log(v + 1) / Math.log(model.maxSamples + 1)) * 100}%` }}
                  >
                    {formatCount(v)}
                  </span>
                ))}
              </span>
            </div>
            <div className={styles.lgHealth} aria-hidden={level < 1}>
              <span className={styles.lgTitle}>Health status (one cell = one sample)</span>
              <span className={styles.lgCats}>
                {HEALTH_CATEGORIES.map(({ label, color }) => (
                  <span key={label}>
                    <i style={{ '--c': color } as CSSProperties} />
                    {label}
                  </span>
                ))}
              </span>
            </div>
          </div>
          <div className={styles.controls} role="toolbar" aria-label="Map controls">
            <label>
              <span className={styles.srOnly}>Go to country</span>
              <select
                value=""
                onChange={(e) => {
                  if (e.target.value) atlas.selectCountry(e.target.value)
                }}
              >
                <option value="">Go to country…</option>
                {jumpOptions.map((c) => (
                  <option key={c.iso3} value={c.iso3}>
                    {c.name} ({formatCount(c.samples)})
                  </option>
                ))}
              </select>
            </label>
            <button type="button" aria-label="Zoom in" onClick={() => atlas.zoomBy(2)}>
              +
            </button>
            <button type="button" aria-label="Zoom out" onClick={() => atlas.zoomBy(0.5)}>
              −
            </button>
            <button type="button" aria-label="Reset view" onClick={() => atlas.reset()}>
              Reset
            </button>
          </div>
          <p className={styles.foot}>{foot}</p>
          {introRunning && (
            <button type="button" className={styles.skip} onClick={() => atlas.finishIntro()}>
              Skip intro
            </button>
          )}
          {selected && (
            <Inspector
              hit={selected}
              model={model}
              scene={atlas.scene}
              atlas={atlas}
              open={openDashboard}
              onClose={() => atlas.select(null)}
            />
          )}
          <div className={styles.tip} ref={tipRef} hidden={!hover} aria-hidden="true">
            {hover && <HoverCard hit={hover} model={model} scene={atlas.scene} />}
          </div>
        </>
      )}
      <p className={styles.srOnly} aria-live="polite">
        {announcement}
      </p>
    </div>
  )
}
