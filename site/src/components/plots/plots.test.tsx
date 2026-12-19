import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const instance = {
  setOption: vi.fn(),
  on: vi.fn(),
  off: vi.fn(),
  resize: vi.fn(),
  dispose: vi.fn(),
}
vi.mock('../charts/echarts', () => ({ echarts: { init: vi.fn(() => instance) } }))

const { CategoryBars, CompletenessBars, Histogram, StackedShare } = await import('.')

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const bins = [
  { start: 0, end: 5, count: 3 },
  { start: 5, end: 10, count: 4 },
]

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const lastOption = () => instance.setOption.mock.calls.at(-1)![0] as any

describe('Histogram', () => {
  it('renders a chart with an accessible summary', () => {
    render(<Histogram bins={bins} unknownCount={2} xLabel="Age (years)" />)
    expect(
      screen.getByRole('img', { name: 'Age (years) histogram: 7 samples with a value, 2 unknown' }),
    ).toBeInTheDocument()
    expect(lastOption().xAxis[0].data.at(-1)).toBe('Unknown')
  })

  it('shows an empty state for an empty selection', () => {
    render(<Histogram bins={bins.map((b) => ({ ...b, count: 0 }))} unknownCount={0} xLabel="Age" />)
    expect(screen.getByTestId('plot-empty')).toHaveTextContent('No samples match')
    expect(instance.setOption).not.toHaveBeenCalled()
  })

  it('reports clicked bins and the unknown bar', () => {
    const onBinClick = vi.fn()
    render(<Histogram bins={bins} unknownCount={2} xLabel="Age" onBinClick={onBinClick} />)
    const click = instance.on.mock.calls.find(([name]) => name === 'click')![1]
    click({ seriesIndex: 0, dataIndex: 1 })
    click({ seriesIndex: 0, dataIndex: 3 })
    click({ seriesIndex: 0, dataIndex: 2 })
    expect(onBinClick.mock.calls).toEqual([[bins[1]], ['unknown']])
  })
})

describe('CategoryBars', () => {
  const items = [
    { label: 'obesity', count: 5, group: 'metabolic' },
    { label: 'other', count: 2 },
    { label: 'unknown', count: 1, group: 'unknown' },
  ]

  it('renders bars and a group legend', () => {
    render(
      <CategoryBars
        items={items}
        label="Health state"
        groups={[{ id: 'metabolic', label: 'Metabolic' }]}
      />,
    )
    expect(screen.getByRole('img', { name: 'Health state: 3 bars, 8 samples' })).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'Health state colours' })).toHaveTextContent(
      'Metabolic',
    )
  })

  it('never reports other as a clicked label', () => {
    const onBarClick = vi.fn()
    render(<CategoryBars items={items} label="Health" onBarClick={onBarClick} />)
    const click = instance.on.mock.calls.find(([name]) => name === 'click')![1]
    click({ dataIndex: 0 })
    click({ dataIndex: 1 })
    expect(onBarClick.mock.calls).toEqual([['obesity']])
  })

  it('shows an empty state when all counts are 0', () => {
    render(<CategoryBars items={[{ label: 'unknown', count: 0 }]} label="Study" />)
    expect(screen.getByTestId('plot-empty')).toBeInTheDocument()
  })
})

describe('StackedShare', () => {
  it('summarises counts and shares in the accessible label', () => {
    render(
      <StackedShare
        label="Sex"
        items={[
          { label: 'female', count: 3 },
          { label: 'male', count: 1 },
          { label: 'unknown', count: 0 },
        ]}
      />,
    )
    expect(
      screen.getByRole('img', { name: 'Sex: Female 3 (75%), Male 1 (25%), Unknown 0 (0%)' }),
    ).toBeInTheDocument()
  })

  it('shows an empty state for an empty selection', () => {
    render(<StackedShare label="Sex" items={[{ label: 'unknown', count: 0 }]} />)
    expect(screen.getByTestId('plot-empty')).toBeInTheDocument()
  })
})

describe('CompletenessBars', () => {
  it('labels each field with its known share', () => {
    render(
      <CompletenessBars
        items={[
          { name: 'sex', label: 'Sex', known: 4500, unknown: 500 },
          { name: 'age_years', label: 'Age', known: 1900, unknown: 3100 },
        ]}
      />,
    )
    const row = screen.getByLabelText('Age: 38% known (1,900 of 5,000)')
    expect(row).toHaveAttribute('title', 'Age: 38% known (1,900 of 5,000)')
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
  })

  it('shows an empty state for an empty selection', () => {
    render(<CompletenessBars items={[{ name: 'sex', label: 'Sex', known: 0, unknown: 0 }]} />)
    expect(screen.getByTestId('plot-empty')).toBeInTheDocument()
  })
})
