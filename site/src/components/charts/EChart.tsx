import { useEffect, useRef, type CSSProperties } from 'react'
import { echarts, type ECharts, type EChartsOption } from './echarts'

export type EChartEventHandlers = Record<string, (params: unknown, chart: ECharts) => void>

export interface EChartProps {
  option: EChartsOption
  /** Event name → handler, e.g. `{ click: (p) => … }`. */
  onEvents?: EChartEventHandlers
  /** Accessible description of what the chart shows (rendered for screen readers). */
  ariaLabel: string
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
  height = 320,
  className,
  style,
  testId,
  onReady,
}: EChartProps) {
  const el = useRef<HTMLDivElement>(null)
  const chart = useRef<ECharts | null>(null)

  useEffect(() => {
    if (!el.current) return
    const instance = echarts.init(el.current, undefined, { renderer: 'canvas' })
    chart.current = instance
    onReady?.(instance)
    const observer =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => instance.resize())
    observer?.observe(el.current)
    return () => {
      observer?.disconnect()
      instance.dispose()
      chart.current = null
    }
    // onReady is intentionally only used on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    chart.current?.setOption({ aria: { enabled: true }, ...option }, { notMerge: true })
  }, [option])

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
    <div
      ref={el}
      role="img"
      aria-label={ariaLabel}
      className={className}
      data-testid={testId}
      style={{ width: '100%', height, ...style }}
    />
  )
}
