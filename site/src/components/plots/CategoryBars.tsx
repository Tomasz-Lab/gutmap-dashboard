import { useMemo } from 'react'
import { OTHER } from '../../engine'
import { EChart, useChartTheme, type EChartEventHandlers } from '../charts'
import type { CategoryItem } from './adapters'
import {
  buildCategoryBarsOption,
  categoryBarsHeight,
  categoryColors,
  categoryRows,
} from './options'
import { PlotEmpty } from './PlotEmpty'
import { categorySummary } from './summaries'
import styles from './plots.module.css'

export interface CategoryBarsProps {
  /** Bars in display order (use `categoryItemsFromResults`: top 15 + other + unknown). */
  items: readonly CategoryItem[]
  /** What the bars count, for the accessible label, e.g. "Health state". */
  label: string
  /** Colour bars by `item.group` using these groups (vocabulary order); legend below. */
  groups?: readonly { id: string; label: string }[]
  /** Clicked label (never `other`), for plot-as-filter wiring. */
  onBarClick?: (label: string) => void
  /** Axis label width in px before truncation (full name stays in the tooltip). */
  labelWidth?: number
  /** Display text of a label; default prettifies snake_case. Pass `(l) => l` for study names. */
  formatLabel?: (label: string) => string
  testId?: string
}

/** Horizontal bar chart of category counts, largest on top, counts at the bar ends. */
export function CategoryBars({
  items,
  label,
  groups,
  onBarClick,
  labelWidth,
  formatLabel,
  testId,
}: CategoryBarsProps) {
  const theme = useChartTheme()
  const { colors, legend } = useMemo(
    () => categoryColors(items, theme, groups),
    [items, theme, groups],
  )
  const option = useMemo(() => {
    const names = new Map(groups?.map((g) => [g.id, g.label]))
    return buildCategoryBarsOption(
      {
        items,
        colors,
        labelWidth,
        formatLabel,
        groupLabel: groups && ((g) => names.get(g) ?? g),
        outlined: groups !== undefined,
      },
      theme,
    )
  }, [items, colors, labelWidth, formatLabel, groups, theme])
  const onEvents = useMemo<EChartEventHandlers | undefined>(
    () =>
      onBarClick && {
        click: (p) => {
          const item = categoryRows(items)[(p as { dataIndex: number }).dataIndex]
          if (item && item.label !== OTHER) onBarClick(item.label)
        },
      },
    [onBarClick, items],
  )
  const description = useMemo(() => categorySummary(items, formatLabel), [items, formatLabel])
  const total = items.reduce((a, d) => a + d.count, 0)
  if (total === 0) return <PlotEmpty />
  return (
    <div className={styles.stack} data-testid={testId}>
      <EChart
        option={option}
        onEvents={onEvents}
        height={categoryBarsHeight(categoryRows(items).length)}
        description={description}
        ariaLabel={`${label}: ${items.length} bars, ${total.toLocaleString('en-US')} samples`}
      />
      {legend.length > 0 && (
        <ul className={styles.legend} aria-label={`${label} colours`}>
          {legend.map((g) => (
            <li key={g.group} className={styles.legendItem}>
              <span
                className={g.unknown ? `${styles.swatch} ${styles.hatch}` : styles.swatch}
                style={{ background: g.unknown ? undefined : g.color }}
                aria-hidden="true"
              />
              {g.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
