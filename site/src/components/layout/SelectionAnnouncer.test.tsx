import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { selectionMessage, unchangedSelectionMessage } from './format'
import { SelectionAnnouncer } from './SelectionAnnouncer'
import { onSelectionSettled } from './selectionSettled'

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const region = () => screen.getByTestId('selection-announcer')

describe('SelectionAnnouncer', () => {
  it('is a polite status region that stays quiet at load', () => {
    const { rerender } = render(<SelectionAnnouncer selected={null} total={null} />)
    expect(region()).toHaveAttribute('aria-live', 'polite')
    expect(region()).toHaveAttribute('role', 'status')
    rerender(<SelectionAnnouncer selected={5000} total={5000} />)
    act(() => vi.advanceTimersByTime(2000))
    expect(region()).toHaveTextContent('')
  })

  it('announces the count once the changes settle', () => {
    const { rerender } = render(<SelectionAnnouncer selected={5000} total={5000} delayMs={500} />)
    rerender(<SelectionAnnouncer selected={4000} total={5000} delayMs={500} />)
    act(() => vi.advanceTimersByTime(300))
    rerender(<SelectionAnnouncer selected={1234} total={5000} delayMs={500} />)
    act(() => vi.advanceTimersByTime(300))
    expect(region()).toHaveTextContent('')
    act(() => vi.advanceTimersByTime(250))
    expect(region()).toHaveTextContent('1,234 of 5,000 samples selected')
  })

  it('announces a filter change that leaves the count as it was, debounced', () => {
    const props = { selected: 1234, total: 5000, delayMs: 500 }
    const { rerender } = render(<SelectionAnnouncer {...props} revision={1} />)
    // Two evaluations in quick succession, same count: one announcement after the pause.
    rerender(<SelectionAnnouncer {...props} revision={2} />)
    act(() => vi.advanceTimersByTime(300))
    rerender(<SelectionAnnouncer {...props} revision={3} />)
    act(() => vi.advanceTimersByTime(300))
    expect(region()).toHaveTextContent('')
    act(() => vi.advanceTimersByTime(250))
    expect(region().textContent).toBe('Filters changed; still 1,234 of 5,000 samples selected')
    // The same message again still changes the region, so it is read out again.
    const first = region().textContent
    rerender(<SelectionAnnouncer {...props} revision={4} />)
    act(() => vi.advanceTimersByTime(600))
    expect(region().textContent).not.toBe(first)
    expect(region()).toHaveTextContent('Filters changed; still 1,234 of 5,000 samples selected')
  })

  it('treats the count after a reload as a new baseline', () => {
    const { rerender } = render(<SelectionAnnouncer selected={10} total={50} revision={1} />)
    rerender(<SelectionAnnouncer selected={null} total={50} revision={null} />)
    rerender(<SelectionAnnouncer selected={10} total={50} revision={2} />)
    act(() => vi.advanceTimersByTime(2000))
    expect(region()).toHaveTextContent('')
  })
})

describe('onSelectionSettled', () => {
  it('fires once per settled change, not at load and not when the count is back', () => {
    const settled: number[] = []
    const off = onSelectionSettled((n) => settled.push(n))
    const { rerender } = render(<SelectionAnnouncer selected={null} total={5000} delayMs={500} />)
    rerender(<SelectionAnnouncer selected={5000} total={5000} delayMs={500} />)
    act(() => vi.advanceTimersByTime(1000))
    expect(settled).toEqual([])
    // A slider drag: several steps, one settled change.
    for (const n of [4000, 3000, 1234]) {
      rerender(<SelectionAnnouncer selected={n} total={5000} delayMs={500} />)
      act(() => vi.advanceTimersByTime(100))
    }
    act(() => vi.advanceTimersByTime(500))
    expect(settled).toEqual([1234])
    // Away and back before the pause: the count did not change.
    rerender(<SelectionAnnouncer selected={99} total={5000} delayMs={500} />)
    act(() => vi.advanceTimersByTime(100))
    rerender(<SelectionAnnouncer selected={1234} total={5000} delayMs={500} />)
    act(() => vi.advanceTimersByTime(600))
    expect(settled).toEqual([1234])
    expect(region()).toHaveTextContent('Filters changed; still 1,234 of 5,000 samples selected')
    // A new evaluation with the same count is announced, but is no settled change.
    rerender(<SelectionAnnouncer selected={1234} total={5000} revision="x" delayMs={500} />)
    act(() => vi.advanceTimersByTime(600))
    expect(settled).toEqual([1234])
    // The next real change fires again.
    rerender(<SelectionAnnouncer selected={42} total={5000} revision="y" delayMs={500} />)
    act(() => vi.advanceTimersByTime(600))
    expect(settled).toEqual([1234, 42])
    expect(region()).toHaveTextContent('42 of 5,000 samples selected')
    off()
    rerender(<SelectionAnnouncer selected={7} total={5000} delayMs={500} />)
    act(() => vi.advanceTimersByTime(600))
    expect(settled).toEqual([1234, 42])
  })
})

describe('selectionMessage', () => {
  it('uses the singular for one sample and leaves out an unknown total', () => {
    expect(selectionMessage(1, 10)).toBe('1 of 10 samples selected')
    expect(selectionMessage(1, null)).toBe('1 sample selected')
    expect(selectionMessage(3, null)).toBe('3 samples selected')
    expect(unchangedSelectionMessage(1, 10)).toBe('Filters changed; still 1 of 10 samples selected')
  })
})
