import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { selectionMessage } from './format'
import { SelectionAnnouncer } from './SelectionAnnouncer'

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
})

describe('selectionMessage', () => {
  it('uses the singular for one sample and leaves out an unknown total', () => {
    expect(selectionMessage(1, 10)).toBe('1 of 10 samples selected')
    expect(selectionMessage(1, null)).toBe('1 sample selected')
    expect(selectionMessage(3, null)).toBe('3 samples selected')
  })
})
