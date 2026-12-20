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

/**
 * Plot panels below the map, in display order, as numbered figures (ADR 0014 §3: Fig. 2a–g
 * the distributions, Fig. 3 metadata completeness). Test ids are stable (`panel-plot-<id>`).
 */
const PLOTS: {
  id: string
  figure: string
  title: string
  /** Serif caption after the title. */
  subtitle: string
  height: string
  /** Span the whole grid (long or wide charts). */
  wide?: boolean
}[] = [
  {
    id: 'age',
    figure: 'Fig. 2a',
    title: 'Age',
    subtitle: 'at sampling, 5-year bins; unknown shown separately.',
    height: '240px',
  },
  {
    id: 'bmi',
    figure: 'Fig. 2b',
    title: 'BMI',
    subtitle: 'with the 18.5, 25 and 30 cut-offs; unknown shown separately.',
    height: '240px',
  },
  {
    id: 'sex',
    figure: 'Fig. 2c',
    title: 'Sex',
    subtitle: 'share of female, male and unknown.',
    height: '64px',
  },
  {
    id: 'antibiotics',
    figure: 'Fig. 2d',
    title: 'Antibiotics',
    subtitle: 'recent antibiotic use: yes, no, unknown.',
    height: '64px',
  },
  {
    id: 'health',
    figure: 'Fig. 2e',
    title: 'Health state',
    subtitle: 'top 15 plus other, coloured by group.',
    height: '24rem',
  },
  {
    id: 'study',
    figure: 'Fig. 2f',
    title: 'Samples per study',
    subtitle: 'top 15 plus other.',
    height: '24rem',
  },
  {
    id: 'depth',
    figure: 'Fig. 2g',
    title: 'Sequencing depth',
    subtitle: 'reads per sample, log scale.',
    height: '240px',
    wide: true,
  },
  {
    id: 'completeness',
    figure: 'Fig. 3',
    title: 'Metadata completeness',
    subtitle: 'share of selected samples with a known value, per field.',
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
            variant="figure"
            figureLabel={plot.figure}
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
