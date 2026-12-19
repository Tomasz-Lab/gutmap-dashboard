import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { RangeFilter, type RangeFilterProps } from './RangeFilter'

afterEach(cleanup)

function setup(props: Partial<RangeFilterProps> = {}) {
  const onChange = vi.fn()
  const utils = render(
    <RangeFilter
      label="Age"
      domain={[0, 100]}
      value={{}}
      includeUnknown={true}
      unknownCount={1234}
      step={1}
      onChange={onChange}
      {...props}
    />,
  )
  return { onChange, ...utils }
}

describe('RangeFilter', () => {
  it('exposes two accessible slider thumbs', () => {
    setup({ value: { min: 20, max: 60 } })
    const min = screen.getByRole('slider', { name: 'Age minimum' })
    const max = screen.getByRole('slider', { name: 'Age maximum' })
    expect(min).toHaveAttribute('aria-valuenow', '20')
    expect(min).toHaveAttribute('aria-valuemin', '0')
    expect(min).toHaveAttribute('aria-valuemax', '60')
    expect(max).toHaveAttribute('aria-valuemin', '20')
    expect(max).toHaveAttribute('aria-valuemax', '100')
    expect(max).toHaveAttribute('aria-valuetext', '60')
  })

  it('moves thumbs with the keyboard', () => {
    const { onChange } = setup({ value: { min: 20, max: 60 } })
    const min = screen.getByRole('slider', { name: 'Age minimum' })
    const max = screen.getByRole('slider', { name: 'Age maximum' })
    fireEvent.keyDown(min, { key: 'ArrowRight' })
    expect(onChange).toHaveBeenLastCalledWith({ min: 21, max: 60, includeUnknown: true })
    fireEvent.keyDown(min, { key: 'PageDown' })
    expect(onChange).toHaveBeenLastCalledWith({ min: 10, max: 60, includeUnknown: true })
    fireEvent.keyDown(min, { key: 'End' })
    expect(onChange).toHaveBeenLastCalledWith({ min: 60, max: 60, includeUnknown: true })
    fireEvent.keyDown(max, { key: 'ArrowDown' })
    expect(onChange).toHaveBeenLastCalledWith({ min: 20, max: 59, includeUnknown: true })
  })

  it('sends undefined for a bound pushed to the domain end', () => {
    const { onChange } = setup({ value: { min: 20, max: 60 } })
    fireEvent.keyDown(screen.getByRole('slider', { name: 'Age minimum' }), { key: 'Home' })
    expect(onChange).toHaveBeenLastCalledWith({ min: undefined, max: 60, includeUnknown: true })
    fireEvent.keyDown(screen.getByRole('slider', { name: 'Age maximum' }), { key: 'End' })
    expect(onChange).toHaveBeenLastCalledWith({ min: 20, max: undefined, includeUnknown: true })
  })

  it('does not let the thumbs cross', () => {
    const { onChange } = setup({ value: { min: 40, max: 40 } })
    fireEvent.keyDown(screen.getByRole('slider', { name: 'Age minimum' }), { key: 'ArrowUp' })
    expect(onChange).not.toHaveBeenCalled()
  })

  it('commits typed bounds on Enter and blur, clamped, and reverts invalid text', () => {
    const { onChange } = setup({ value: { max: 60 } })
    const minInput = screen.getByRole('textbox', { name: 'Age minimum value' })
    fireEvent.change(minInput, { target: { value: '18' } })
    fireEvent.keyDown(minInput, { key: 'Enter' })
    expect(onChange).toHaveBeenLastCalledWith({ min: 18, max: 60, includeUnknown: true })
    fireEvent.change(minInput, { target: { value: '75' } })
    fireEvent.blur(minInput)
    expect(onChange).toHaveBeenLastCalledWith({ min: 60, max: 60, includeUnknown: true })
    onChange.mockClear()
    fireEvent.change(minInput, { target: { value: 'abc' } })
    fireEvent.blur(minInput)
    expect(onChange).not.toHaveBeenCalled()
    expect(minInput).toHaveValue('')
  })

  it('toggles include unknown and shows its count', () => {
    const { onChange } = setup({ value: { min: 20 } })
    const box = screen.getByRole('checkbox', { name: /include unknown \(1,234\)/i })
    expect(box).toBeChecked()
    fireEvent.click(box)
    expect(onChange).toHaveBeenLastCalledWith({ min: 20, max: undefined, includeUnknown: false })
  })

  it('supports a log scale with compact labels and a histogram', () => {
    const { onChange } = setup({
      label: 'Reads',
      domain: [1e5, 1e9],
      scale: 'log',
      step: undefined,
      value: { min: 1e6 },
      histogram: { edges: [1e5, 1e6, 1e7, 1e8, 1e9], counts: [5, 50, 20, 1] },
    })
    const min = screen.getByRole('slider', { name: 'Reads minimum' })
    expect(min).toHaveAttribute('aria-valuetext', '1M')
    expect(min.style.left).toBe('25%')
    expect(screen.getByTestId('range-histogram').children).toHaveLength(4)
    fireEvent.keyDown(min, { key: 'ArrowRight' })
    const call = onChange.mock.lastCall![0] as { min: number }
    expect(call.min).toBeGreaterThan(1e6)
    expect(call.min).toBeLessThan(1.2e6)
  })
})
