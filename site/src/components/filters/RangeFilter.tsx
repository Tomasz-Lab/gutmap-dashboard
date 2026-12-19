import { useId, useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'
import { formatCount } from '../layout/format'
import {
  clamp,
  defaultStep,
  formatRangeValue,
  fractionToValue,
  normalizeDomain,
  parseNumberInput,
  snapValue,
  stepValue,
  valueToFraction,
  type RangeScale,
  type StepKey,
} from './scale'
import styles from './RangeFilter.module.css'

/** Bounds of a range filter; a missing bound means "no bound" on that side. */
export interface RangeValue {
  min?: number
  max?: number
}

export interface RangeChange extends RangeValue {
  includeUnknown: boolean
}

export interface RangeHistogram {
  /** Bin edges, `counts.length + 1` values, ascending (engine `rangeFacets[col].edges`). */
  edges: readonly number[]
  counts: readonly number[]
}

export interface RangeFilterProps {
  label: string
  /** Full-data extent of the column `[min, max]`; for `scale="log"` it must be > 0. */
  domain: readonly [number, number]
  value: RangeValue
  includeUnknown: boolean
  /** Samples with an unknown value under the other filters. */
  unknownCount: number
  /** Optional mini histogram drawn behind the slider (counts under the other filters). */
  histogram?: RangeHistogram
  scale?: RangeScale
  /** Keyboard and drag step on a linear scale (default: 1/100 of the domain). */
  step?: number
  /** Formats values for the thumbs' aria-valuetext and the summary. */
  format?: (n: number) => string
  /**
   * Called with the new bounds. A bound at (or beyond) the domain end is sent as
   * `undefined`, so a slider pushed back to its ends stops filtering.
   */
  onChange: (change: RangeChange) => void
}

type Thumb = 'min' | 'max'

const KEY_STEPS: Record<string, StepKey> = {
  ArrowRight: 'up',
  ArrowUp: 'up',
  ArrowLeft: 'down',
  ArrowDown: 'down',
  PageUp: 'pageUp',
  PageDown: 'pageDown',
}

/**
 * Range filter with a dual-thumb slider, numeric inputs, an optional mini histogram and an
 * "include unknown" box. Supports a log scale (read counts).
 */
export function RangeFilter({
  label,
  domain,
  value,
  includeUnknown,
  unknownCount,
  histogram,
  scale = 'linear',
  step,
  format,
  onChange,
}: RangeFilterProps) {
  const id = useId()
  const trackRef = useRef<HTMLDivElement>(null)
  const [dragging, setDragging] = useState<Thumb | null>(null)
  const dom = normalizeDomain(domain, scale)
  const [domLo, domHi] = dom
  const lo = clamp(value.min ?? domLo, domLo, domHi)
  const hi = clamp(value.max ?? domHi, lo, domHi)
  const fmt = format ?? ((n: number) => formatRangeValue(n, scale))
  const gridStep = scale === 'linear' ? (step ?? defaultStep(dom)) : undefined

  function emit(min: number | undefined, max: number | undefined, unknown = includeUnknown) {
    onChange({
      min: min === undefined || min <= domLo ? undefined : min,
      max: max === undefined || max >= domHi ? undefined : max,
      includeUnknown: unknown,
    })
  }

  function setThumb(thumb: Thumb, next: number) {
    if (thumb === 'min') emit(clamp(next, domLo, hi), value.max)
    else emit(value.min, clamp(next, lo, domHi))
  }

  function onThumbKey(thumb: Thumb, event: KeyboardEvent<HTMLDivElement>) {
    const current = thumb === 'min' ? lo : hi
    let next: number
    if (event.key === 'Home') next = thumb === 'min' ? domLo : lo
    else if (event.key === 'End') next = thumb === 'min' ? hi : domHi
    else {
      const key = KEY_STEPS[event.key]
      if (!key) return
      next = stepValue(current, key, dom, scale, step)
    }
    event.preventDefault()
    next = thumb === 'min' ? clamp(next, domLo, hi) : clamp(next, lo, domHi)
    if (next !== current) setThumb(thumb, next)
  }

  function valueAtPointer(clientX: number): number | null {
    const rect = trackRef.current?.getBoundingClientRect()
    if (!rect || rect.width <= 0) return null
    const f = (clientX - rect.left) / rect.width
    return snapValue(fractionToValue(f, dom, scale), dom, scale, gridStep)
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return
    const v = valueAtPointer(event.clientX)
    if (v === null) return
    const f = valueToFraction(v, dom, scale)
    const fLo = valueToFraction(lo, dom, scale)
    const fHi = valueToFraction(hi, dom, scale)
    // Nearest thumb; when both sit together pick the side the pointer is on.
    const thumb: Thumb =
      Math.abs(f - fLo) < Math.abs(f - fHi) || (fLo === fHi && f < fLo) ? 'min' : 'max'
    event.preventDefault()
    event.currentTarget.setPointerCapture?.(event.pointerId)
    document.getElementById(`${id}-${thumb}`)?.focus()
    setDragging(thumb)
    setThumb(thumb, v)
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!dragging) return
    const v = valueAtPointer(event.clientX)
    if (v !== null) setThumb(dragging, v)
  }

  function endDrag(event: PointerEvent<HTMLDivElement>) {
    if (!dragging) return
    event.currentTarget.releasePointerCapture?.(event.pointerId)
    setDragging(null)
  }

  const fLo = valueToFraction(lo, dom, scale) * 100
  const fHi = valueToFraction(hi, dom, scale) * 100
  const active = value.min !== undefined || value.max !== undefined
  const summary = active ? `${fmt(lo)} \u2013 ${fmt(hi)}` : 'Any'

  return (
    <div className={styles.range} role="group" aria-labelledby={`${id}-label`}>
      <div className={styles.head}>
        <span id={`${id}-label`} className={styles.title}>
          {label}
        </span>
        <span className={styles.summary} aria-live="polite">
          {summary}
        </span>
      </div>

      <div
        ref={trackRef}
        className={styles.slider}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        {histogram && (
          <MiniHistogram histogram={histogram} domain={dom} scale={scale} lo={lo} hi={hi} />
        )}
        <div className={styles.track}>
          <div className={styles.fill} style={{ left: `${fLo}%`, width: `${fHi - fLo}%` }} />
        </div>
        {(['min', 'max'] as const).map((thumb) => {
          const now = thumb === 'min' ? lo : hi
          return (
            <div
              key={thumb}
              id={`${id}-${thumb}`}
              role="slider"
              tabIndex={0}
              className={styles.thumb}
              data-dragging={dragging === thumb || undefined}
              style={{ left: `${thumb === 'min' ? fLo : fHi}%` }}
              aria-label={`${label} ${thumb === 'min' ? 'minimum' : 'maximum'}`}
              aria-orientation="horizontal"
              aria-valuemin={thumb === 'min' ? domLo : lo}
              aria-valuemax={thumb === 'min' ? hi : domHi}
              aria-valuenow={now}
              aria-valuetext={fmt(now)}
              onKeyDown={(event) => onThumbKey(thumb, event)}
            />
          )
        })}
      </div>

      <div className={styles.inputs}>
        <NumberField
          label={`${label} minimum value`}
          value={value.min}
          placeholder={fmt(domLo)}
          onCommit={(n) => emit(n === undefined ? undefined : clamp(n, domLo, hi), value.max)}
        />
        <span className={styles.dash} aria-hidden="true">
          {'\u2013'}
        </span>
        <NumberField
          label={`${label} maximum value`}
          value={value.max}
          placeholder={fmt(domHi)}
          onCommit={(n) => emit(value.min, n === undefined ? undefined : clamp(n, lo, domHi))}
        />
      </div>

      <label className={styles.unknown}>
        <input
          type="checkbox"
          checked={includeUnknown}
          onChange={(event) => emit(value.min, value.max, event.target.checked)}
        />
        <span>
          Include unknown <span className={styles.count}>({formatCount(unknownCount)})</span>
        </span>
      </label>
    </div>
  )
}

interface NumberFieldProps {
  label: string
  value: number | undefined
  placeholder: string
  /** Called with the parsed number, or `undefined` when the field was cleared. */
  onCommit: (value: number | undefined) => void
}

function toText(value: number | undefined): string {
  return value === undefined ? '' : String(Number(value.toPrecision(10)))
}

/** Text input for a bound; typed text is kept until Enter or blur, invalid text is reverted. */
function NumberField({ label, value, placeholder, onCommit }: NumberFieldProps) {
  const [draft, setDraft] = useState(() => toText(value))
  const [shown, setShown] = useState(value)
  if (shown !== value) {
    // The bound changed from outside (slider, reset): show the new value.
    setShown(value)
    setDraft(toText(value))
  }

  function commit() {
    const n = parseNumberInput(draft)
    if (n !== undefined && !Number.isFinite(n)) {
      setDraft(toText(value))
      return
    }
    if (n === value) return
    onCommit(n)
    // If the parent keeps the old value (e.g. clamped to the same bound), show it again.
    setDraft(toText(value))
  }

  return (
    <input
      type="text"
      inputMode="decimal"
      className={styles.input}
      aria-label={label}
      placeholder={placeholder}
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') commit()
        if (event.key === 'Escape') setDraft(toText(value))
      }}
    />
  )
}

interface MiniHistogramProps {
  histogram: RangeHistogram
  domain: readonly [number, number]
  scale: RangeScale
  lo: number
  hi: number
}

/** Bars of the column's distribution behind the slider; bins inside the range are highlighted. */
function MiniHistogram({ histogram, domain, scale, lo, hi }: MiniHistogramProps) {
  const { edges, counts } = histogram
  const max = Math.max(1, ...counts)
  return (
    <div className={styles.histogram} aria-hidden="true" data-testid="range-histogram">
      {counts.map((count, i) => {
        const a = edges[i]
        const b = edges[i + 1]
        if (a === undefined || b === undefined) return null
        const left = valueToFraction(a, domain, scale) * 100
        const right = valueToFraction(b, domain, scale) * 100
        const inside = b > lo && a < hi
        return (
          <div
            key={i}
            className={inside ? styles.bar : `${styles.bar} ${styles.barOut}`}
            style={{
              left: `${left}%`,
              width: `${Math.max(0, right - left)}%`,
              height: `${(count / max) * 100}%`,
            }}
          />
        )
      })}
    </div>
  )
}
