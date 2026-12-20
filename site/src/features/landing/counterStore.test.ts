import { describe, expect, it, vi } from 'vitest'
import { createCounterStore, ZERO_TOTALS } from './counterStore'

describe('createCounterStore', () => {
  it('notifies subscribers on change only', () => {
    const store = createCounterStore(ZERO_TOTALS)
    const listener = vi.fn()
    const unsubscribe = store.subscribe(listener)
    store.set(ZERO_TOTALS)
    expect(listener).not.toHaveBeenCalled()
    store.set(null)
    expect(store.get()).toBeNull()
    expect(listener).toHaveBeenCalledOnce()
    unsubscribe()
    store.set(ZERO_TOTALS)
    expect(listener).toHaveBeenCalledOnce()
  })
})
