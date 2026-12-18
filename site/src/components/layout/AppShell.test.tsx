import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { AppShell } from './AppShell'

function renderShell() {
  return render(
    <AppShell header={<header>Header</header>} filters={<p>Filter widgets</p>}>
      <p>Content</p>
    </AppShell>,
  )
}

// Vitest runs without globals, so Testing Library does not clean up on its own.
afterEach(cleanup)

describe('AppShell filter drawer', () => {
  it('toggles open and closed with an accessible button', () => {
    renderShell()
    const toggle = screen.getByRole('button', { name: 'Filters' })
    const drawer = screen.getByTestId('filter-drawer')
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(toggle).toHaveAttribute('aria-controls', drawer.id)
    expect(drawer).toHaveAttribute('data-open', 'false')

    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(drawer).toHaveAttribute('data-open', 'true')
    expect(screen.getByRole('button', { name: 'Close filters' })).toHaveFocus()

    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(drawer).toHaveAttribute('data-open', 'false')
  })

  it('closes with the close button and with Escape, returning focus to the toggle', () => {
    renderShell()
    const toggle = screen.getByRole('button', { name: 'Filters' })

    fireEvent.click(toggle)
    fireEvent.click(screen.getByRole('button', { name: 'Close filters' }))
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(toggle).toHaveFocus()

    fireEvent.click(toggle)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
  })

  it('renders the main landmark with a skip link target', () => {
    renderShell()
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main')
    expect(screen.getByRole('link', { name: 'Skip to main content' })).toHaveAttribute(
      'href',
      '#main',
    )
  })
})
