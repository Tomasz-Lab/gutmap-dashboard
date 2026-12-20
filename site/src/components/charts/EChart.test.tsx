import { act, cleanup, render, screen } from '@testing-library/react'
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
    expect(instance.setOption).toHaveBeenCalledWith({ series: [] }, { notMerge: true })
  })

  it('links a visually hidden text version of the data', () => {
    render(<EChart option={{}} ariaLabel="Health state" description="healthy 2,989." />)
    const chart = screen.getByRole('img', { name: 'Health state' })
    expect(chart).toHaveAccessibleDescription('healthy 2,989.')
  })

  it('holds back updates while off screen and draws the newest one when visible', () => {
    let notify: (entries: { isIntersecting: boolean }[]) => void = () => undefined
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(cb: typeof notify) {
          notify = cb
        }
        observe() {}
        disconnect() {}
      },
    )
    try {
      const { rerender } = render(<EChart option={{ series: [1] }} ariaLabel="x" />)
      expect(instance.setOption).toHaveBeenLastCalledWith({ series: [1] }, { notMerge: true })
      act(() => notify([{ isIntersecting: false }]))
      rerender(<EChart option={{ series: [2] }} ariaLabel="x" />)
      rerender(<EChart option={{ series: [3] }} ariaLabel="x" />)
      expect(instance.setOption).toHaveBeenCalledTimes(1)
      act(() => notify([{ isIntersecting: true }]))
      expect(instance.setOption).toHaveBeenCalledTimes(2)
      expect(instance.setOption).toHaveBeenLastCalledWith({ series: [3] }, { notMerge: true })
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('turns animations off when the user prefers reduced motion', () => {
    const original = window.matchMedia
    window.matchMedia = vi.fn((query: string) => ({
      matches: query === '(prefers-reduced-motion: reduce)',
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })) as unknown as typeof window.matchMedia
    try {
      render(<EChart option={{ series: [] }} ariaLabel="x" />)
      expect(instance.setOption).toHaveBeenLastCalledWith(
        { series: [], animation: false },
        { notMerge: true },
      )
    } finally {
      window.matchMedia = original
    }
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
