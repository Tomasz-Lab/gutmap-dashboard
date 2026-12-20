import { useEffect, useId, useRef, type CSSProperties } from 'react'
import { echarts, type ECharts, type EChartsOption } from './echarts'
import { usePrefersReducedMotion } from './useReducedMotion'

export type EChartEventHandlers = Record<string, (params: unknown, chart: ECharts) => void>

export interface EChartProps {
  option: EChartsOption
  /** Event name → handler, e.g. `{ click: (p) => … }`. */
  onEvents?: EChartEventHandlers
  /** Accessible name of the chart: what it shows, in one short phrase. */
  ariaLabel: string
  /**
   * Text version of the data (e.g. every bar with its count), rendered visually hidden and
   * linked with `aria-describedby`, since the canvas itself is not readable.
   */
  description?: string
  height?: number | string
  className?: string
  style?: CSSProperties
  testId?: string
  /** Called once with the chart instance (e.g. to register a map or dispatch actions). */
  onReady?: (chart: ECharts) => void
}

/**
 * Thin React wrapper around a tree-shaken ECharts instance: creates it once, applies
 * option updates with `notMerge`, resizes with its container and disposes on unmount.
 */
export function EChart({
  option,
  onEvents,
  ariaLabel,
  description,
  height = 320,
  className,
  style,
  testId,
  onReady,
}: EChartProps) {
  const el = useRef<HTMLDivElement>(null)
  const chart = useRef<ECharts | null>(null)
  const descriptionId = useId()
  const reducedMotion = usePrefersReducedMotion()
  // Off-screen charts keep their newest option here and draw it when they scroll into view, so
  // a filter change only redraws what the user can see (ECharts is most of its main-thread cost).
  const visible = useRef(true)
  const pending = useRef<EChartsOption | null>(null)

  useEffect(() => {
    if (!el.current) return
    const instance = echarts.init(el.current, undefined, { renderer: 'canvas' })
    chart.current = instance
    onReady?.(instance)
    const observer =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => instance.resize())
    observer?.observe(el.current)
    const viewport =
      typeof IntersectionObserver === 'undefined'
        ? null
        : new IntersectionObserver(
            (entries) => {
              const entry = entries[entries.length - 1]
              if (!entry) return
              visible.current = entry.isIntersecting
              if (entry.isIntersecting && pending.current) {
                instance.setOption(pending.current, { notMerge: true })
                pending.current = null
              }
            },
            { rootMargin: '200px 0px' },
          )
    viewport?.observe(el.current)
    return () => {
      observer?.disconnect()
      viewport?.disconnect()
      instance.dispose()
      chart.current = null
    }
    // onReady is intentionally only used on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    // The accessible name and description live on the container (below); ECharts' own aria
    // component is not registered, so nothing overwrites them.
    const next = reducedMotion ? { ...option, animation: false } : option
    if (visible.current) {
      pending.current = null
      chart.current?.setOption(next, { notMerge: true })
    } else {
      pending.current = next
    }
  }, [option, reducedMotion])

  useEffect(() => {
    const instance = chart.current
    if (!instance || !onEvents) return
    const bound = Object.entries(onEvents).map(([name, handler]) => {
      const fn = (params: unknown) => handler(params, instance)
      instance.on(name, fn)
      return [name, fn] as const
    })
    return () => {
      // The init effect's cleanup runs first on unmount (and on StrictMode's simulated
      // unmount) and has disposed the instance; `off` on it would log "disposed" warnings.
      if (chart.current !== instance) return
      bound.forEach(([name, fn]) => instance.off(name, fn))
    }
  }, [onEvents])

  return (
    <>
      <div
        ref={el}
        role="img"
        aria-label={ariaLabel}
        aria-describedby={description ? descriptionId : undefined}
        className={className}
        data-testid={testId}
        style={{ width: '100%', height, ...style }}
      />
      {description && (
        <p id={descriptionId} className="visually-hidden">
          {description}
        </p>
      )}
    </>
  )
}
