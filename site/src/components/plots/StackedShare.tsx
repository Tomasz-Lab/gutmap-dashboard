import { useMemo } from 'react'
import { EChart, useChartTheme, type EChartEventHandlers } from '../charts'
import type { CategoryItem } from './adapters'
import { formatCategory, formatCount, formatShare } from './format'
import { buildStackedShareOption } from './options'
import { PlotEmpty } from './PlotEmpty'

export interface StackedShareProps {
  /** Segments in display order, `unknown` last (use `shareItemsFromResults`). */
  items: readonly CategoryItem[]
  /** Field name for the accessible label, e.g. "Sex". */
  label: string
  /** Clicked label, for plot-as-filter wiring. */
  onSegmentClick?: (label: string) => void
  testId?: string
}

/** One horizontal 100% stacked bar with percentages, counts in the legend below. */
export function StackedShare({ items, label, onSegmentClick, testId }: StackedShareProps) {
  const theme = useChartTheme()
  const option = useMemo(() => buildStackedShareOption(items, theme), [items, theme])
  const onEvents = useMemo<EChartEventHandlers | undefined>(
    () =>
      onSegmentClick && {
        click: (p) => {
          const item = items[(p as { seriesIndex: number }).seriesIndex]
          if (item) onSegmentClick(item.label)
        },
      },
    [onSegmentClick, items],
  )
  const total = items.reduce((a, d) => a + d.count, 0)
  if (total === 0) return <PlotEmpty minHeight="4.5rem" />
  const summary = items
    .map(
      (d) => `${formatCategory(d.label)} ${formatCount(d.count)} (${formatShare(d.count, total)})`,
    )
    .join(', ')
  return (
    <EChart
      option={option}
      onEvents={onEvents}
      height={64}
      testId={testId}
      ariaLabel={`${label}: ${summary}`}
    />
  )
}
