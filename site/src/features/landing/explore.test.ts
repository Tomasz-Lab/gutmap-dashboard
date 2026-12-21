import { describe, expect, it, vi } from 'vitest'
import { createExploreOpener } from './explore'
import { countryFilters } from './route'

const flush = () => new Promise((r) => setTimeout(r, 0))

describe('createExploreOpener', () => {
  it('plays the sheen first, then opens the dashboard once', async () => {
    let finish!: () => void
    const sheen = vi.fn(() => new Promise<void>((r) => (finish = r)))
    const open = vi.fn()
    const opener = createExploreOpener({ open, sheen, reducedMotion: false })
    opener.open()
    expect(sheen).toHaveBeenCalledWith('left')
    expect(open).not.toHaveBeenCalled()
    finish()
    await flush()
    expect(open).toHaveBeenCalledOnce()
  })

  it('starts the sheen from the selection for a country', async () => {
    const sheen = vi.fn(() => Promise.resolve())
    const open = vi.fn()
    const opener = createExploreOpener({ open, sheen, reducedMotion: false })
    opener.open(countryFilters('DEU'), 'selection')
    expect(sheen).toHaveBeenCalledWith('selection')
    await flush()
    expect(open).toHaveBeenCalledWith(countryFilters('DEU'))
  })

  it('ignores a second click (double click, Enter during the sheen) until reset', async () => {
    const sheen = vi.fn(() => Promise.resolve())
    const open = vi.fn()
    const opener = createExploreOpener({ open, sheen, reducedMotion: false })
    opener.open()
    opener.open()
    opener.open(countryFilters('SWE'), 'selection')
    await flush()
    expect(sheen).toHaveBeenCalledOnce()
    expect(open).toHaveBeenCalledOnce()
    expect(opener.busy).toBe(true)
    opener.reset()
    opener.open()
    await flush()
    expect(open).toHaveBeenCalledTimes(2)
  })

  it('opens at once under reduced motion, without a sheen', () => {
    const sheen = vi.fn(() => Promise.resolve())
    const open = vi.fn()
    createExploreOpener({ open, sheen, reducedMotion: true }).open()
    expect(sheen).not.toHaveBeenCalled()
    expect(open).toHaveBeenCalledOnce()
  })

  it('opens at once without an atlas, or from Table 1', () => {
    const open = vi.fn()
    createExploreOpener({ open, sheen: () => null, reducedMotion: false }).open()
    expect(open).toHaveBeenCalledOnce()
    const sheen = vi.fn(() => Promise.resolve())
    createExploreOpener({ open, sheen, reducedMotion: false }).open(countryFilters('DEU'), null)
    expect(sheen).not.toHaveBeenCalled()
    expect(open).toHaveBeenCalledTimes(2)
  })

  it('still opens when the sheen fails', async () => {
    const open = vi.fn()
    const opener = createExploreOpener({
      open,
      sheen: () => Promise.reject(new Error('x')),
      reducedMotion: false,
    })
    opener.open()
    await flush()
    expect(open).toHaveBeenCalledOnce()
  })
})
