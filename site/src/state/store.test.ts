import { describe, expect, it } from 'vitest'
import type { Results } from '../engine'
import { dashboardReducer, hasActiveFilters, initialState } from './store'

const source = { baseUrl: '/data/', versioned: false }
const results = { selectedCount: 1 } as Results

describe('dashboardReducer', () => {
  it('sets, replaces and clears one field filter', () => {
    let s = initialState(source)
    s = dashboardReducer(s, {
      type: 'setFieldFilter',
      field: 'sex',
      filter: { kind: 'set', values: ['female'] },
    })
    s = dashboardReducer(s, {
      type: 'setFieldFilter',
      field: 'age_years',
      filter: { kind: 'range', min: 18, includeUnknown: false },
    })
    expect(Object.keys(s.filters)).toEqual(['sex', 'age_years'])
    s = dashboardReducer(s, { type: 'setFieldFilter', field: 'sex', filter: null })
    expect(Object.keys(s.filters)).toEqual(['age_years'])
    s = dashboardReducer(s, { type: 'resetFilters' })
    expect(s.filters).toEqual({})
    expect(dashboardReducer(s, { type: 'resetFilters' })).toBe(s)
  })

  it('stays loading until the first results, then is ready', () => {
    let s = initialState(source)
    s = dashboardReducer(s, { type: 'progress', progress: { stage: 'parse', loaded: 0, total: 1 } })
    expect(s.progress?.stage).toBe('parse')
    s = dashboardReducer(s, { type: 'loaded', info: { rowCount: 3 } as never })
    expect(s.status).toBe('loading')
    s = dashboardReducer(s, { type: 'results', results })
    expect(s.status).toBe('ready')
    expect(s.results).toBe(results)
  })

  it('keeps results on evaluate errors once ready, fails the load otherwise', () => {
    const loading = dashboardReducer(initialState(source), {
      type: 'evaluateFailed',
      message: 'bad',
    })
    expect(loading).toMatchObject({ status: 'error', error: 'bad' })

    const ready = dashboardReducer(initialState(source), { type: 'results', results })
    const failed = dashboardReducer(ready, { type: 'evaluateFailed', message: 'bad filter' })
    expect(failed).toMatchObject({ status: 'ready', results, evaluateError: 'bad filter' })
  })

  it('records load errors and clears them on a new attempt', () => {
    let s = dashboardReducer(initialState(source), { type: 'loadFailed', message: 'offline' })
    expect(s).toMatchObject({ status: 'error', error: 'offline' })
    s = dashboardReducer(s, { type: 'loadStarted' })
    expect(s).toMatchObject({ status: 'loading', error: null, progress: null })
  })
})

describe('hasActiveFilters', () => {
  it('ignores filters that do not narrow the selection', () => {
    expect(hasActiveFilters({})).toBe(false)
    expect(hasActiveFilters({ sex: { kind: 'set', values: [] } })).toBe(false)
    expect(hasActiveFilters({ age: { kind: 'range', includeUnknown: true } })).toBe(false)
    expect(hasActiveFilters({ sex: { kind: 'set', values: ['male'] } })).toBe(true)
  })
})
