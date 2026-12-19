import { describe, expect, it } from 'vitest'
import { resolveDataSource } from './dataSource'

describe('resolveDataSource', () => {
  it('defaults to the bundled data under the site base path', () => {
    expect(resolveDataSource({ baseUrl: '/gutmap-dashboard/' })).toEqual({
      baseUrl: '/gutmap-dashboard/data/',
      versioned: false,
    })
    expect(resolveDataSource({ baseUrl: '/', dataUrl: '  ' })).toEqual({
      baseUrl: '/data/',
      versioned: false,
    })
  })

  it('treats VITE_DATA_URL as a bucket prefix with current.json', () => {
    expect(
      resolveDataSource({
        baseUrl: '/gutmap-dashboard/',
        dataUrl: 'http://localhost:4566/gutmap-dev/dashboard',
      }),
    ).toEqual({ baseUrl: 'http://localhost:4566/gutmap-dev/dashboard/', versioned: true })
  })

  it('reads the Vite env by default', () => {
    const source = resolveDataSource()
    expect(source.baseUrl.endsWith('/')).toBe(true)
  })
})
