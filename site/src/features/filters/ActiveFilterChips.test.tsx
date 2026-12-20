import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { FilterPanel } from '../../components/layout'
import { ActiveFilterChips } from './ActiveFilterChips'
import type { Chip } from './model'

afterEach(cleanup)

const chip = (key: string): Chip => ({ key, field: key, label: `Chip ${key}`, remove: null })

function Harness({ initial }: { initial: Chip[] }) {
  const [chips, setChips] = useState(initial)
  return (
    <FilterPanel
      selected={1}
      total={2}
      onReset={() => setChips([])}
      resetDisabled={chips.length === 0}
    >
      <ActiveFilterChips chips={chips} onRemove={(c) => setChips(chips.filter((x) => x !== c))} />
    </FilterPanel>
  )
}

describe('ActiveFilterChips focus', () => {
  it('moves focus to the next chip after a removal, then to the last one', () => {
    render(<Harness initial={[chip('a'), chip('b'), chip('c')]} />)
    const removeB = screen.getByRole('button', { name: 'Remove filter Chip b' })
    removeB.focus()
    fireEvent.click(removeB)
    expect(screen.getByRole('button', { name: 'Remove filter Chip c' })).toHaveFocus()
    fireEvent.click(screen.getByRole('button', { name: 'Remove filter Chip c' }))
    expect(screen.getByRole('button', { name: 'Remove filter Chip a' })).toHaveFocus()
  })

  it('moves focus to the Filters heading when the last chip is removed', () => {
    render(<Harness initial={[chip('a')]} />)
    fireEvent.click(screen.getByRole('button', { name: 'Remove filter Chip a' }))
    expect(screen.getByRole('heading', { name: 'Filters' })).toHaveFocus()
  })

  it('moves focus to the Filters heading after Reset all disables itself', () => {
    render(<Harness initial={[chip('a')]} />)
    const reset = screen.getByRole('button', { name: 'Reset all' })
    reset.focus()
    fireEvent.click(reset)
    expect(reset).toBeDisabled()
    expect(screen.getByRole('heading', { name: 'Filters' })).toHaveFocus()
  })
})
