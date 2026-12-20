import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { createCounterStore } from './counterStore'
import { formatTbp } from './format'
import { HeadlineNumbers } from './HeadlineNumbers'

afterEach(cleanup)

const TOTALS = { samples: 5000, countries: 26, studies: 40, bases: 44_176_519_656_900 }

describe('HeadlineNumbers', () => {
  it('counts up from the store and ends on the final numbers', () => {
    const store = createCounterStore({ samples: 1234.4, countries: 3, studies: 5, bases: 1.25e12 })
    render(<HeadlineNumbers totals={TOTALS} store={store} />)
    const visible = (id: string) =>
      screen.getByTestId(`headline-${id}`).querySelector('[aria-hidden="true"]')
    expect(visible('samples')).toHaveTextContent('1,234')
    expect(visible('bases')).toHaveTextContent('1.3')
    // screen readers always get the final values
    expect(screen.getByTestId('headline-samples')).toHaveTextContent('5,000')
    act(() => store.set(null))
    expect(visible('samples')).toHaveTextContent('5,000')
    expect(visible('countries')).toHaveTextContent('26')
    expect(visible('studies')).toHaveTextContent('40')
    expect(visible('bases')).toHaveTextContent('44.2')
  })

  it('shows dashes while loading', () => {
    render(<HeadlineNumbers totals={null} store={createCounterStore(null)} />)
    expect(screen.getByTestId('headline-samples')).toHaveTextContent('–')
    expect(screen.queryByTestId('headline-bases')).toBeNull()
  })

  it('formats terabase pairs', () => {
    expect(formatTbp(44_176_519_656_900)).toBe('44.2')
    expect(formatTbp(512_000_000_000_000)).toBe('512.0')
  })
})
