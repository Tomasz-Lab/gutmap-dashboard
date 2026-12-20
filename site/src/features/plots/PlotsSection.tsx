import { lazy, Suspense } from 'react'
import { ChartSkeleton } from '../../components/charts/ChartSkeleton'
import { Panel, PanelSection } from '../../components/layout'
import { useDashboard } from '../../state'
import styles from './PlotsSection.module.css'

// ECharts is loaded in its own chunk, in parallel with the data (keeps the main bundle small).
// Start fetching the charts chunk as soon as the page loads, in parallel with the data, rather
// than when the first results render.
const plotChartModule = import('./PlotChart')
const PlotChart = lazy(() => plotChartModule)

/** Plot panels below the map, in display order. Test ids are stable (`panel-plot-<id>`). */
const PLOTS: {
  id: string
  title: string
  subtitle: string
  height: string
  /** Span the whole grid (long or wide charts). */
  wide?: boolean
}[] = [
  { id: 'age', title: 'Age', subtitle: 'Histogram, 5-year bins', height: '240px' },
  {
    id: 'bmi',
    title: 'BMI',
    subtitle: 'Histogram with 18.5 / 25 / 30 reference lines',
    height: '240px',
  },
  { id: 'sex', title: 'Sex', subtitle: 'Female, male, unknown', height: '64px' },
  { id: 'antibiotics', title: 'Antibiotics', subtitle: 'Yes, no, unknown', height: '64px' },
  {
    id: 'health',
    title: 'Health state',
    subtitle: 'Top 15 plus other, coloured by group',
    height: '24rem',
  },
  { id: 'study', title: 'Samples per study', subtitle: 'Top 15 plus other', height: '24rem' },
  {
    id: 'depth',
    title: 'Sequencing depth',
    subtitle: 'Reads per sample, log scale',
    height: '240px',
    wide: true,
  },
  {
    id: 'completeness',
    title: 'Metadata completeness',
    subtitle: 'Share of selected samples with a known value, per field',
    height: '24rem',
    wide: true,
  },
]

const NO_VALUES: readonly string[] = []

/** Distribution plots of the current selection; a skeleton per panel until results arrive. */
export function PlotsSection() {
  const { results, columns, lookups } = useDashboard()
  const values = (column: string) => columns[column]?.values ?? NO_VALUES
  return (
    <PanelSection title="Distributions" testId="plots">
      {PLOTS.map((plot) => {
        const skeleton = <ChartSkeleton height={plot.height} />
        return (
          <Panel
            key={plot.id}
            title={plot.title}
            subtitle={plot.subtitle}
            headingLevel={3}
            testId={`panel-plot-${plot.id}`}
            className={plot.wide ? styles.wide : undefined}
          >
            {results ? (
              <Suspense fallback={skeleton}>
                <PlotChart id={plot.id} results={results} values={values} lookups={lookups} />
              </Suspense>
            ) : (
              skeleton
            )}
          </Panel>
        )
      })}
    </PanelSection>
  )
}
