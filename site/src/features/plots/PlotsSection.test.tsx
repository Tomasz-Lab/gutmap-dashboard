import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { categoricalColumn, createDataset, numericColumn, textColumn } from '../../engine'
import { DashboardProvider } from '../../state'
import { inProcessClient, pendingClient } from '../../test/dashboardClient'
import type { DataLoader, LoadedData } from '../../worker/loader'

// jsdom has no canvas: record the options the charts get instead.
const options: { el: string; option: unknown }[] = []
vi.mock('../../components/charts/echarts', () => ({
  echarts: {
    init: (el: HTMLElement) => ({
      setOption: (option: unknown) => options.push({ el: el.getAttribute('aria-label')!, option }),
      on() {},
      off() {},
      resize() {},
      dispose() {},
    }),
  },
}))

const { PlotsSection } = await import('./PlotsSection')

afterEach(() => {
  cleanup()
  options.length = 0
})

const source = { baseUrl: '/data/', versioned: false }

function loader({ withDepth = true } = {}): DataLoader {
  const columns = [
    textColumn('run_accession', ['SRRSYN1', 'SRRSYN2', 'SRRSYN3', 'SRRSYN4'], 'id'),
    categoricalColumn('dataset', ['Study A', 'Study A', 'Study B', 'unknown']),
    categoricalColumn('sex', ['female', 'male', 'unknown', 'female']),
    categoricalColumn('antibiotics', ['no', 'no', 'yes', 'unknown']),
    categoricalColumn('health_label', ["Crohn's disease", 'healthy', 'unknown', "Crohn's disease"]),
    numericColumn('age_years', [31.5, null, 2, 70]),
    numericColumn('bmi', [18, 24.9, null, 31]),
    ...(withDepth ? [numericColumn('read_count', [1e6, 2e7, null, 5e5])] : []),
  ]
  const dataset = createDataset(columns)
  const data: LoadedData = {
    manifest: {
      schema_version: 1,
      data_version: 'fixture',
      source: 'synthetic',
      created_at: '2026-12-18T12:00:00Z',
      row_count: dataset.rowCount,
      files: { samples: 'samples.parquet' },
    },
    dataset,
    countries: [],
    health: {
      groups: [
        { id: 'healthy', label: 'Healthy / control' },
        { id: 'gi_ibd', label: 'IBD, gastrointestinal & liver' },
        { id: 'unknown', label: 'Unknown' },
      ],
      labels: [
        { label: 'healthy', group: 'healthy' },
        { label: "Crohn's disease", group: 'gi_ibd' },
        { label: 'unknown', group: 'unknown' },
      ],
    },
    columns: [
      {
        name: 'run_accession',
        label: 'Run accession',
        kind: 'id',
        group: 'identity',
        filter: 'none',
        default_visible: true,
      },
      {
        name: 'age_years',
        label: 'Age (years)',
        kind: 'num',
        group: 'host',
        filter: 'range',
        default_visible: true,
      },
      {
        name: 'bmi',
        label: 'BMI',
        kind: 'num',
        group: 'host',
        filter: 'range',
        default_visible: true,
      },
      {
        name: 'sex',
        label: 'Sex',
        kind: 'cat',
        group: 'host',
        filter: 'checkbox',
        default_visible: true,
      },
    ],
  }
  return { load: async () => data }
}

function renderPlots(createClient = () => inProcessClient(loader())) {
  return render(
    <DashboardProvider source={source} createClient={createClient}>
      <PlotsSection />
    </DashboardProvider>,
  )
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const optionFor = (label: RegExp): any => options.findLast((o) => label.test(o.el))?.option

const IDS = ['age', 'bmi', 'health', 'sex', 'depth', 'antibiotics', 'study', 'completeness']

describe('PlotsSection', () => {
  it('shows a skeleton in every panel until results arrive', () => {
    renderPlots(pendingClient)
    for (const id of IDS) {
      expect(
        within(screen.getByTestId(`panel-plot-${id}`)).getByTestId('chart-skeleton'),
      ).toBeInTheDocument()
    }
  })

  it('renders a chart in every panel once loaded', async () => {
    renderPlots()
    await screen.findByTestId('plot-age')
    for (const id of IDS) {
      const panel = screen.getByTestId(`panel-plot-${id}`)
      expect(within(panel).getByTestId(`plot-${id}`)).toBeInTheDocument()
      expect(within(panel).queryByTestId('chart-skeleton')).not.toBeInTheDocument()
    }
  })

  it('keeps health labels as in the vocabulary, unknown included', async () => {
    renderPlots()
    await screen.findByTestId('plot-health')
    await waitFor(() => expect(optionFor(/^Health state/)).toBeDefined())
    expect(optionFor(/^Health state/).yAxis.data).toEqual([
      "Crohn's disease",
      'healthy',
      '',
      'Unknown',
    ])
    const legend = screen.getByRole('list', { name: 'Health state colours' })
    expect(legend).toHaveTextContent('IBD, gastrointestinal & liver')
    // Unknown is always listed last in the legend.
    expect(legend.lastElementChild).toHaveTextContent('Unknown')
  })

  it('labels studies by dataset name and always shows unknown', async () => {
    renderPlots()
    await screen.findByTestId('plot-study')
    await waitFor(() => expect(optionFor(/^Samples per study/)).toBeDefined())
    expect(optionFor(/^Samples per study/).yAxis.data).toEqual([
      'Study A',
      'Study B',
      '',
      'Unknown',
    ])
  })

  it('shows sex and antibiotics with an unknown segment', async () => {
    renderPlots()
    await screen.findByTestId('plot-sex')
    await waitFor(() => expect(optionFor(/^Sex/)).toBeDefined())
    const names = (o: { series: { name: string }[] }) => o.series.map((s) => s.name)
    expect(names(optionFor(/^Sex/))).toEqual(['Female', 'Male', 'Unknown'])
    expect(names(optionFor(/^Antibiotics/))).toEqual(['Yes', 'No', 'Unknown'])
  })

  it('lists completeness with labels from columns.json, skipping id columns', async () => {
    renderPlots()
    const list = await screen.findByTestId('plot-completeness')
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((li) => li.getAttribute('aria-label')),
    ).toEqual([
      'Age (years): 75% known (3 of 4)',
      'BMI: 75% known (3 of 4)',
      'Sex: 75% known (3 of 4)',
    ])
  })

  it('says when a column is not in the dataset', async () => {
    renderPlots(() => inProcessClient(loader({ withDepth: false })))
    await screen.findByTestId('plot-age')
    expect(
      within(screen.getByTestId('panel-plot-depth')).getByTestId('plot-empty'),
    ).toHaveTextContent('Not available in this dataset.')
  })
})
