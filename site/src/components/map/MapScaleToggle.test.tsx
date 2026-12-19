import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MapScaleToggle } from './MapScaleToggle'

afterEach(cleanup)

describe('MapScaleToggle', () => {
  it('marks the active scale and reports changes only', () => {
    const onScaleChange = vi.fn()
    render(<MapScaleToggle scale="linear" onScaleChange={onScaleChange} />)
    expect(screen.getByRole('group', { name: 'Colour scale' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Linear' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Linear' }))
    expect(onScaleChange).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Log' }))
    expect(onScaleChange).toHaveBeenCalledWith('log')
  })
})
