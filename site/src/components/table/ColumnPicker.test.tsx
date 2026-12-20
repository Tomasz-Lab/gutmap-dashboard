import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ColumnPicker } from './ColumnPicker'

afterEach(cleanup)

const columns = [
  { name: 'run_accession', label: 'Run accession', group: 'identity' },
  { name: 'sex', label: 'Sex', group: 'host' },
]

describe('ColumnPicker', () => {
  it('closes on Escape and gives the focus back to its button', () => {
    render(
      <ColumnPicker
        columns={columns}
        visible={new Set(['sex'])}
        onChange={vi.fn()}
        onReset={vi.fn()}
      />,
    )
    const button = screen.getByRole('button', { name: 'Columns (1/2)' })
    fireEvent.click(button)
    expect(button).toHaveAttribute('aria-expanded', 'true')
    const checkbox = screen.getByRole('checkbox', { name: 'Run accession' })
    checkbox.focus()
    fireEvent.keyDown(checkbox, { key: 'Escape' })
    expect(button).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('group', { name: 'Table columns' })).toBeNull()
    expect(button).toHaveFocus()
  })
})
