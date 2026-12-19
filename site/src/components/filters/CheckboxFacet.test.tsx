import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CheckboxFacet } from './CheckboxFacet'

afterEach(cleanup)

const options = [
  { value: 'unknown', count: 120 },
  { value: 'female', label: 'Female', count: 5400 },
  { value: 'male', label: 'Male', count: 0 },
]

describe('CheckboxFacet', () => {
  it('lists options with counts, unknown last, zero counts dimmed', () => {
    render(<CheckboxFacet label="Sex" options={options} selected={[]} onChange={() => {}} />)
    expect(screen.getByRole('group', { name: 'Sex' })).toBeInTheDocument()
    const items = screen.getAllByRole('listitem')
    expect(items.map((li) => within(li).getByRole('checkbox').id && li.textContent)).toEqual([
      'Femaleonly5,400',
      'Maleonly0',
      'unknownonly120',
    ])
    expect(items[1]!.className).toMatch(/empty/)
    expect(items[2]!.className).toMatch(/unknown/)
  })

  it('toggles values (OR within the field)', () => {
    const onChange = vi.fn()
    const { rerender } = render(
      <CheckboxFacet label="Sex" options={options} selected={['female']} onChange={onChange} />,
    )
    expect(screen.getByRole('checkbox', { name: 'Female' })).toBeChecked()
    fireEvent.click(screen.getByRole('checkbox', { name: 'unknown' }))
    expect(onChange).toHaveBeenLastCalledWith(['female', 'unknown'])
    rerender(
      <CheckboxFacet label="Sex" options={options} selected={['female']} onChange={onChange} />,
    )
    fireEvent.click(screen.getByRole('checkbox', { name: 'Female' }))
    expect(onChange).toHaveBeenLastCalledWith([])
  })

  it('"only" selects a single option', () => {
    const onChange = vi.fn()
    render(
      <CheckboxFacet label="Sex" options={options} selected={['female']} onChange={onChange} />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Only Male' }))
    expect(onChange).toHaveBeenCalledWith(['male'])
  })
})
