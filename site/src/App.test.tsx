import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import App from './App'

describe('App', () => {
  it('shows the title and the app version', () => {
    render(<App />)
    expect(screen.getByRole('heading', { name: 'gutMAP dashboard' })).toBeInTheDocument()
    expect(screen.getByText(/^Version /)).toBeInTheDocument()
  })
})
