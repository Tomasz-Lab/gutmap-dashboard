import { cleanup, render, screen } from '@testing-library/react'
import { StrictMode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const instance = {
  setOption: vi.fn(),
  on: vi.fn(),
  off: vi.fn(),
  resize: vi.fn(),
  dispose: vi.fn(),
}
vi.mock('./echarts', () => ({ echarts: { init: vi.fn(() => instance) } }))

const { EChart } = await import('./EChart')
const { readChartTheme } = await import('./theme')

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('EChart', () => {
  it('renders an accessible container and applies the option', () => {
    render(<EChart option={{ series: [] }} ariaLabel="Age histogram" testId="chart" />)
    expect(screen.getByRole('img', { name: 'Age histogram' })).toBeInTheDocument()
    expect(instance.setOption).toHaveBeenCalledWith(
      { aria: { enabled: true }, series: [] },
      { notMerge: true },
    )
  })

  it('binds events and disposes on unmount', () => {
    const click = vi.fn()
    const { rerender, unmount } = render(<EChart option={{}} ariaLabel="x" onEvents={{ click }} />)
    expect(instance.on).toHaveBeenCalledWith('click', expect.any(Function))
    rerender(<EChart option={{}} ariaLabel="x" onEvents={{ click: vi.fn() }} />)
    expect(instance.off).toHaveBeenCalledWith('click', expect.any(Function))
    unmount()
    expect(instance.dispose).toHaveBeenCalled()
  })
})

describe('readChartTheme', () => {
  it('falls back to the default palette without tokens', () => {
    const theme = readChartTheme()
    expect(theme.categorical).toHaveLength(7)
    expect(theme.sequential).toHaveLength(9)
    expect(theme.unknown).toMatch(/^#/)
  })
})

describe('EChart under StrictMode', () => {
  it('does not unbind events from a disposed instance (StrictMode remount)', () => {
    const click = vi.fn()
    render(
      <StrictMode>
        <EChart option={{}} ariaLabel="x" onEvents={{ click }} />
      </StrictMode>,
    )
    // StrictMode ran the cleanups once: dispose came first, so `off` must have been skipped.
    expect(instance.dispose).toHaveBeenCalledTimes(1)
    expect(instance.off).not.toHaveBeenCalled()
  })
})
