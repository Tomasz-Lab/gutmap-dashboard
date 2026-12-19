// The charts of the plot panels. Loaded lazily by `PlotsSection` so ECharts stays out of the
// main bundle.
import type { ReactNode } from 'react'
import {
  CategoryBars,
  CompletenessBars,
  categoryItemsFromResults,
  completenessFromResults,
  healthItemsFromResults,
  Histogram,
  HISTOGRAM_PRESETS,
  histogramFromResults,
  PlotEmpty,
  shareItemsFromResults,
  StackedShare,
} from '../../components/plots'
import type { Results } from '../../engine'
import type { DashboardLookups } from '../../state'

export interface PlotContext {
  results: Results
  /** Dictionary of a categorical column (`DatasetInfo.columns[].values`), `[]` if absent. */
  values: (column: string) => readonly string[]
  lookups: DashboardLookups | null
}

type Plot = (ctx: PlotContext) => ReactNode

/** Vocabulary labels and study names are shown exactly as they are in the data. */
const asIs = (label: string) => label
const LABEL_WIDTH = 170

/** Shown when the dataset has no such column (e.g. depth in a build without read counts). */
const notAvailable = <PlotEmpty message="Not available in this dataset." />

function histogram(column: string, testId: string): Plot {
  return ({ results }) => {
    const data = histogramFromResults(results, column)
    if (!data) return notAvailable
    return <Histogram {...data} {...HISTOGRAM_PRESETS[column]!} testId={testId} />
  }
}

function share(column: string, label: string, testId: string): Plot {
  return ({ results, values }) => {
    const items = shareItemsFromResults(results, column, values(column))
    if (!items) return notAvailable
    return <StackedShare items={items} label={label} testId={testId} />
  }
}

const PLOTS: Record<string, Plot> = {
  age: histogram('age_years', 'plot-age'),
  bmi: histogram('bmi', 'plot-bmi'),
  health: ({ results, values, lookups }) => {
    const health = lookups?.health
    const items = health && healthItemsFromResults(results, values('health_label'), health)
    if (!items) return notAvailable
    return (
      <CategoryBars
        items={items}
        label="Health state"
        groups={health.groups}
        formatLabel={asIs}
        labelWidth={LABEL_WIDTH}
        testId="plot-health"
      />
    )
  },
  sex: share('sex', 'Sex', 'plot-sex'),
  depth: histogram('read_count', 'plot-depth'),
  antibiotics: share('antibiotics', 'Antibiotics', 'plot-antibiotics'),
  study: ({ results, values }) => {
    const items = categoryItemsFromResults(results, 'dataset', values('dataset'))
    if (!items) return notAvailable
    return (
      <CategoryBars
        items={items}
        label="Samples per study"
        formatLabel={asIs}
        labelWidth={LABEL_WIDTH}
        testId="plot-study"
      />
    )
  },
  completeness: ({ results, lookups }) => (
    <CompletenessBars
      items={completenessFromResults(results, lookups?.columns ?? null)}
      testId="plot-completeness"
    />
  ),
}

/** The chart of one plot panel (`id` as in `PlotsSection`). */
export default function PlotChart({ id, ...ctx }: PlotContext & { id: string }) {
  const plot = PLOTS[id]
  return plot ? plot(ctx) : notAvailable
}
