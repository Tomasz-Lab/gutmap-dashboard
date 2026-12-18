import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import App from './App'

// Vitest runs without globals, so Testing Library does not clean up on its own.
afterEach(cleanup)

describe('App', () => {
  it('shows the title and the app version', () => {
    render(<App />)
    expect(screen.getByRole('heading', { level: 1, name: 'gutMAP dashboard' })).toBeInTheDocument()
    expect(screen.getByTestId('app-version')).toHaveTextContent(`v${__APP_VERSION__}`)
  })

  it('renders all landmark regions', () => {
    render(<App />)
    expect(screen.getByRole('banner')).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Project links' })).toBeInTheDocument()
    expect(screen.getByRole('complementary', { name: 'Filters' })).toBeInTheDocument()
    expect(screen.getByRole('main')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Summary' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Export' })).toBeInTheDocument()
    expect(screen.getByRole('contentinfo')).toBeInTheDocument()
  })

  it('links to the repository and the docs', () => {
    render(<App />)
    const nav = screen.getByRole('navigation', { name: 'Project links' })
    expect(within(nav).getByRole('link', { name: 'GitHub' })).toHaveAttribute(
      'href',
      'https://github.com/Tomasz-Lab/gutmap-dashboard',
    )
    expect(within(nav).getByRole('link', { name: 'Docs' })).toHaveAttribute(
      'href',
      expect.stringContaining('/docs'),
    )
  })

  it('renders every placeholder panel with a stable test id', () => {
    render(<App />)
    const ids = [
      'panel-map',
      'plots',
      'panel-plot-age',
      'panel-plot-bmi',
      'panel-plot-health',
      'panel-plot-sex',
      'panel-plot-depth',
      'panel-plot-antibiotics',
      'panel-plot-study',
      'panel-plot-completeness',
      'panel-table',
      'filter-panel',
      'export-bar',
    ]
    for (const id of ids) expect(screen.getByTestId(id)).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Samples by country' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Metadata completeness' })).toBeInTheDocument()
  })

  it('shows placeholders until data are loaded', () => {
    render(<App />)
    for (const id of ['samples', 'studies', 'countries']) {
      expect(screen.getByTestId(`counter-${id}`)).toHaveTextContent('\u2013')
    }
    expect(screen.getByTestId('filter-live-count')).toHaveTextContent('\u2013 of \u2013 samples')
    expect(screen.getByRole('button', { name: 'Reset all' })).toBeDisabled()
    expect(screen.getByTestId('export-count')).toHaveTextContent('0 samples selected')
    const exportBar = screen.getByRole('region', { name: 'Export' })
    for (const button of within(exportBar).getAllByRole('button')) expect(button).toBeDisabled()
  })

  it('keeps headings in order', () => {
    render(<App />)
    const levels = screen.getAllByRole('heading').map((h) => Number(h.tagName.slice(1)))
    expect(levels[0]).toBe(1)
    levels.forEach((level, i) => {
      if (i > 0) expect(level - levels[i - 1]!).toBeLessThanOrEqual(1)
    })
  })
})
