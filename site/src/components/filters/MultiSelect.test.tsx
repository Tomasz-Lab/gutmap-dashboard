import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MultiSelect, type MultiSelectProps } from './MultiSelect'

afterEach(cleanup)

const groups = [
  { id: 'europe', label: 'Europe' },
  { id: 'asia', label: 'Asia' },
]
const options = [
  { value: 'DEU', label: 'Germany', group: 'europe', count: 300 },
  { value: 'FRA', label: 'France', group: 'europe', count: 200 },
  { value: 'POL', label: 'Poland', group: 'europe', count: 0 },
  { value: 'CHN', label: 'China', group: 'asia', count: 900 },
  { value: 'unknown', count: 40 },
]

function Harness(props: Partial<MultiSelectProps> & { spy?: (v: string[]) => void }) {
  const [selected, setSelected] = useState<string[]>(props.selected ? [...props.selected] : [])
  return (
    <MultiSelect
      label="Country"
      groups={groups}
      options={options}
      {...props}
      selected={selected}
      onChange={(v) => {
        props.spy?.(v)
        setSelected(v)
      }}
    />
  )
}

function openList() {
  const input = screen.getByRole('combobox', { name: 'Country' })
  fireEvent.click(input)
  return input
}

describe('MultiSelect', () => {
  it('opens a grouped listbox with counts', () => {
    render(<Harness />)
    const input = openList()
    expect(input).toHaveAttribute('aria-expanded', 'true')
    const listbox = screen.getByRole('listbox', { name: 'Country' })
    const names = within(listbox)
      .getAllByRole('option')
      .map((o) => o.textContent)
    expect(names).toEqual([
      'Europe500',
      'Germany300',
      'France200',
      'Poland0',
      'Asia900',
      'China900',
      'unknown40',
    ])
  })

  it('filters options by search (diacritics and group names included)', () => {
    render(<Harness />)
    const input = openList()
    fireEvent.change(input, { target: { value: 'fra' } })
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Europe500',
      'France200',
    ])
    fireEvent.change(input, { target: { value: 'asia' } })
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Asia900', 'China900'])
    fireEvent.change(input, { target: { value: 'zzz' } })
    expect(screen.queryAllByRole('option')).toHaveLength(0)
    expect(screen.getByText('No matches')).toBeInTheDocument()
  })

  it('selects options and shows removable chips', () => {
    const spy = vi.fn()
    render(<Harness spy={spy} />)
    openList()
    fireEvent.click(screen.getByRole('option', { name: /Germany/ }))
    expect(spy).toHaveBeenLastCalledWith(['DEU'])
    expect(screen.getByRole('option', { name: /Germany/ })).toHaveAttribute('aria-selected', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Remove Germany' }))
    expect(spy).toHaveBeenLastCalledWith([])
  })

  it('selects a whole group with a tri-state header and one group chip', () => {
    const spy = vi.fn()
    render(<Harness spy={spy} selected={['FRA']} />)
    openList()
    const europe = screen.getByRole('option', { name: /Europe/ })
    expect(europe).toHaveAttribute('aria-checked', 'mixed')
    fireEvent.click(europe)
    expect(spy).toHaveBeenLastCalledWith(['FRA', 'DEU', 'POL'])
    expect(screen.getByRole('option', { name: /Europe/ })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('button', { name: 'Remove Europe (all)' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Remove France' })).toBeNull()
    fireEvent.click(screen.getByRole('option', { name: /Europe/ }))
    expect(spy).toHaveBeenLastCalledWith([])
  })

  it('supports keyboard navigation', () => {
    const spy = vi.fn()
    render(<Harness spy={spy} />)
    const input = screen.getByRole('combobox', { name: 'Country' })
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(input).toHaveAttribute('aria-expanded', 'true')
    const first = screen.getAllByRole('option')[0]!
    expect(input).toHaveAttribute('aria-activedescendant', first.id)
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(spy).toHaveBeenLastCalledWith(['DEU'])
    fireEvent.keyDown(input, { key: 'Backspace' })
    expect(spy).toHaveBeenLastCalledWith([])
    fireEvent.keyDown(input, { key: 'Escape' })
    expect(input).toHaveAttribute('aria-expanded', 'false')
  })

  it('renders source links and a clear button', () => {
    const spy = vi.fn()
    render(
      <Harness
        spy={spy}
        groups={undefined}
        selected={['PRJEB1']}
        options={[
          {
            value: 'PRJEB1',
            label: 'Study one',
            count: 10,
            href: 'https://www.ebi.ac.uk/ena/browser/view/PRJEB1',
          },
        ]}
      />,
    )
    openList()
    const link = screen.getByRole('link', { name: 'Open source for Study one' })
    expect(link).toHaveAttribute('href', 'https://www.ebi.ac.uk/ena/browser/view/PRJEB1')
    expect(link).toHaveAttribute('target', '_blank')
    fireEvent.click(link)
    expect(spy).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Clear Country' }))
    expect(spy).toHaveBeenLastCalledWith([])
  })
  it('renders several links per option without toggling it', () => {
    const spy = vi.fn()
    render(
      <Harness
        spy={spy}
        groups={undefined}
        selected={[]}
        options={[
          {
            value: 'PRJSYN0001',
            label: 'Synth_2023 (PRJSYN0001)',
            count: 10,
            links: [
              {
                label: 'ENA',
                href: 'https://www.ebi.ac.uk/ena/browser/view/PRJSYN0001',
                ariaLabel: 'ENA record for PRJSYN0001',
              },
              {
                label: 'PubMed',
                href: 'https://pubmed.ncbi.nlm.nih.gov/99000001/',
                ariaLabel: 'PubMed 99000001',
              },
            ],
          },
          { value: 'PRJSYN0002', count: 3, links: [{ label: 'Docs', href: 'https://x.test/' }] },
        ]}
      />,
    )
    openList()
    const ena = screen.getByRole('link', { name: 'ENA record for PRJSYN0001' })
    expect(ena).toHaveAttribute('href', 'https://www.ebi.ac.uk/ena/browser/view/PRJSYN0001')
    expect(ena).toHaveTextContent('ENA')
    const pubmed = screen.getByRole('link', { name: 'PubMed 99000001' })
    expect(pubmed).toHaveAttribute('href', 'https://pubmed.ncbi.nlm.nih.gov/99000001/')
    expect(pubmed).toHaveAttribute('target', '_blank')
    expect(pubmed).toHaveAttribute('rel', 'noopener noreferrer')
    expect(screen.getByRole('link', { name: 'Docs' })).toHaveAttribute('href', 'https://x.test/')
    fireEvent.click(ena)
    fireEvent.click(pubmed)
    expect(spy).not.toHaveBeenCalled()
  })
})
