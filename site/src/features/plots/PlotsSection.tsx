import { Panel, PanelSection, Placeholder } from '../../components/layout'

/** Plot panels below the map, in display order (wired in Phase 5). */
const PLOTS = [
  { id: 'age', title: 'Age', subtitle: 'Histogram, 5-year bins' },
  { id: 'bmi', title: 'BMI', subtitle: 'Histogram with 18.5 / 25 / 30 reference lines' },
  { id: 'health', title: 'Health state', subtitle: 'Top 15 plus other' },
  { id: 'sex', title: 'Sex', subtitle: 'Female, male, unknown' },
  { id: 'depth', title: 'Sequencing depth', subtitle: 'Histogram, log scale' },
  { id: 'antibiotics', title: 'Antibiotics', subtitle: 'Yes, no, unknown' },
  { id: 'study', title: 'Samples per study', subtitle: 'Top 15 plus other' },
  { id: 'completeness', title: 'Metadata completeness', subtitle: 'Known vs unknown per field' },
] as const

/** Distribution plots. Owned by the Phase 5 work (#28–#30). */
export function PlotsSection() {
  return (
    <PanelSection title="Distributions" testId="plots">
      {PLOTS.map((plot) => (
        <Panel
          key={plot.id}
          title={plot.title}
          subtitle={plot.subtitle}
          headingLevel={3}
          testId={`panel-plot-${plot.id}`}
        >
          <Placeholder label={`${plot.title} chart`} hint="Coming in Phase 5" />
        </Panel>
      ))}
    </PanelSection>
  )
}
