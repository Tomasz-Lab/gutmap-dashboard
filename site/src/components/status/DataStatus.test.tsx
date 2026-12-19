import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { DataStatus } from './DataStatus'
import { describeProgress } from './progress'

afterEach(cleanup)

describe('describeProgress', () => {
  it('describes each load stage', () => {
    expect(describeProgress(null)).toBe('Reading the data manifest…')
    expect(describeProgress({ stage: 'samples', loaded: 1_250_000, total: 2_500_000 })).toBe(
      'Downloading samples: 1.3 of 2.5 MB',
    )
    expect(describeProgress({ stage: 'samples', loaded: 500_000, total: null })).toBe(
      'Downloading samples: 0.5 MB',
    )
    expect(describeProgress({ stage: 'lookups', loaded: 1, total: 1 })).toBe('Loading lookups…')
    expect(describeProgress({ stage: 'parse', loaded: 0, total: 1 })).toBe('Preparing the data…')
  })
})

describe('DataStatus', () => {
  const noop = () => {}

  it('renders nothing when ready', () => {
    const { container } = render(
      <DataStatus status="ready" progress={null} error={null} onRetry={noop} />,
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('shows a determinate bar while downloading', () => {
    render(
      <DataStatus
        status="loading"
        progress={{ stage: 'samples', loaded: 1, total: 4 }}
        error={null}
        onRetry={noop}
      />,
    )
    const bar = screen.getByRole('progressbar')
    expect(bar).toHaveAttribute('value', '1')
    expect(bar).toHaveAttribute('max', '4')
  })
})
