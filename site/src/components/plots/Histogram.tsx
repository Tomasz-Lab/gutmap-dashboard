import { useMemo } from 'react'
import { EChart, useChartTheme, type EChartEventHandlers } from '../charts'
import type { HistogramBin, ReferenceLine } from './adapters'
import { formatCompact, formatNumber } from './format'
import { buildHistogramOption } from './options'
import { PlotEmpty } from './PlotEmpty'
import { histogramSummary } from './summaries'

export interface HistogramProps {
  bins: readonly HistogramBin[]
  /** Samples with no value; always drawn as a separate hatched grey bar. */
  unknownCount: number
  /** Axis title, e.g. "Age (years)". */
  xLabel: string
  /** `log` for log-spaced bins (sequencing depth). Default `linear`. */
  scale?: 'linear' | 'log'
  /** Dashed vertical lines, e.g. BMI cut-offs. */
  referenceLines?: readonly ReferenceLine[]
  /** Formats bin edges on the axis and in tooltips. */
  formatX?: (value: number) => string
  /** Value grid lines, only where reading values matters (sequencing depth). */
  valueGrid?: boolean
  /** Clicked bin (or `'unknown'`), for plot-as-filter wiring. */
  onBinClick?: (bin: HistogramBin | 'unknown') => void
  height?: number
  testId?: string
}

/** Histogram of one numeric field with a separate "unknown" bar at the end. */
export function Histogram({
  bins,
  unknownCount,
  xLabel,
  scale = 'linear',
  referenceLines,
  formatX,
  valueGrid,
  onBinClick,
  height = 240,
  testId,
}: HistogramProps) {
  const theme = useChartTheme()
  const option = useMemo(
    () =>
      buildHistogramOption(
        { bins, unknownCount, xLabel, scale, referenceLines, formatX, valueGrid },
        theme,
      ),
    [bins, unknownCount, xLabel, scale, referenceLines, formatX, valueGrid, theme],
  )
  const onEvents = useMemo<EChartEventHandlers | undefined>(
    () =>
      onBinClick && {
        click: (p) => {
          const { seriesIndex, dataIndex } = p as { seriesIndex: number; dataIndex: number }
          if (seriesIndex !== 0) return
          if (dataIndex < bins.length) onBinClick(bins[dataIndex]!)
          else if (dataIndex === bins.length + 1) onBinClick('unknown')
        },
      },
    [onBinClick, bins],
  )
  const description = useMemo(
    () =>
      histogramSummary(
        bins,
        unknownCount,
        formatX ?? (scale === 'log' ? formatCompact : formatNumber),
      ),
    [bins, unknownCount, formatX, scale],
  )
  const known = bins.reduce((a, b) => a + b.count, 0)
  if (known + unknownCount === 0) return <PlotEmpty minHeight={`${height}px`} />
  return (
    <EChart
      option={option}
      onEvents={onEvents}
      height={height}
      testId={testId}
      description={description}
      ariaLabel={`${xLabel} histogram: ${known.toLocaleString('en-US')} samples with a value, ${unknownCount.toLocaleString('en-US')} unknown`}
    />
  )
}
