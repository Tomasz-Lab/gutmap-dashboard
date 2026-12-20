import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { MapLegend } from './MapLegend'

afterEach(cleanup)

describe('MapLegend', () => {
  it('shows the ramp with nice ticks and both swatches', () => {
    render(<MapLegend counts={[1077, 3, 0]} scale="log" unknown={2} />)
    const legend = screen.getByTestId('map-legend')
    expect(legend).toHaveTextContent('Samples per country (log)')
    expect(legend).toHaveTextContent(/^Samples per country \(log\)1101001,000/)
    expect(legend).toHaveTextContent('0 samples')
    expect(legend).toHaveTextContent('Unknown country: 2')
  })

  it('lists unknown even when it is 0, and follows the linear scale', () => {
    render(<MapLegend counts={[2]} scale="linear" unknown={0} />)
    const legend = screen.getByTestId('map-legend')
    expect(legend).toHaveTextContent('Samples per country (linear)12')
    expect(legend).toHaveTextContent('Unknown country: 0')
  })
})
