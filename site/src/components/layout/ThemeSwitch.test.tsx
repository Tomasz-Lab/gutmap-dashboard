import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { getTheme, setTheme, subscribeTheme, THEME_STORAGE_KEY } from '../../styles/theme'
import { ThemeSwitch } from './ThemeSwitch'

// Vitest runs without globals, so Testing Library does not clean up on its own.
afterEach(() => {
  cleanup()
  document.documentElement.removeAttribute('data-theme')
  localStorage.clear()
})

describe('ThemeSwitch', () => {
  it('is a labelled group of toggle buttons, dark by default', () => {
    render(<ThemeSwitch />)
    const group = screen.getByRole('group', { name: 'Theme' })
    expect(group).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Dark' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Paper' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('sets data-theme on <html> and stores the choice', async () => {
    render(<ThemeSwitch />)
    fireEvent.click(screen.getByRole('button', { name: 'Paper' }))
    expect(document.documentElement).toHaveAttribute('data-theme', 'paper')
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('paper')
    // The switch re-renders from the attribute (MutationObserver, a microtask later).
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Paper' })).toHaveAttribute('aria-pressed', 'true'),
    )

    fireEvent.click(screen.getByRole('button', { name: 'Dark' }))
    expect(getTheme()).toBe('dark')
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark')
  })

  it('follows a change of the attribute made elsewhere', async () => {
    render(<ThemeSwitch />)
    await act(async () => {
      document.documentElement.setAttribute('data-theme', 'paper')
      await Promise.resolve() // MutationObserver callbacks run as microtasks
    })
    expect(screen.getByRole('button', { name: 'Paper' })).toHaveAttribute('aria-pressed', 'true')
  })
})

describe('theme store', () => {
  it('notifies subscribers when data-theme changes', async () => {
    let calls = 0
    const unsubscribe = subscribeTheme(() => calls++)
    setTheme('paper')
    await Promise.resolve()
    expect(calls).toBe(1)
    unsubscribe()
    setTheme('dark')
    await Promise.resolve()
    expect(calls).toBe(1)
  })
})
