// @vitest-environment node
import { describe, expect, it } from 'vitest'
import type { CategoricalColumn, NumericColumn, TextColumn } from '../engine'
import { fixtureParquet } from '../test/parquetFixture'
import { createParquetLoader, fetchBytes, parseSamples, type Manifest } from './loader'

describe('parseSamples', () => {
  it('converts Parquet columns into the column model', async () => {
    const ds = await parseSamples(fixtureParquet())
    expect(ds.rowCount).toBe(3)
    expect(ds.columns.map((c) => c.name)).toEqual([
      'run_accession',
      'study_accession',
      'country_iso3',
      'sex',
      'paper_pmid',
      'age_years',
      'pub_year',
      'read_count',
      'extra_note',
      'extra_score',
    ])

    const run = ds.byName.run_accession as TextColumn
    expect(run.kind).toBe('id')
    expect(run.values).toEqual(['SRRSYN1', 'SRRSYN2', 'SRRSYN3'])

    const sex = ds.byName.sex as CategoricalColumn
    expect(sex.kind).toBe('cat')
    expect(sex.codes).toBeInstanceOf(Uint16Array)
    expect([...sex.codes].map((c) => sex.values[c])).toEqual(['female', 'male', 'unknown'])
    expect(sex.values[sex.unknownCode]).toBe('unknown')

    const pmid = ds.byName.paper_pmid as TextColumn
    expect(pmid.kind).toBe('text')
    expect(pmid.values).toEqual(['123', '', '456'])

    const age = ds.byName.age_years as NumericColumn
    expect(age.values).toBeInstanceOf(Float32Array)
    expect(age.values[0]).toBeCloseTo(31.5)
    expect(age.values[1]).toBeNaN()

    const year = ds.byName.pub_year as NumericColumn
    expect([...year.values]).toEqual([2020, 2021, NaN])

    const reads = ds.byName.read_count as NumericColumn
    expect(reads.values).toBeInstanceOf(Float64Array)
    expect([...reads.values]).toEqual([12_345_678_901, NaN, 5])

    // not in the contract: inferred from the Parquet type
    expect(ds.byName.extra_note?.kind).toBe('text')
    expect(ds.byName.extra_score?.kind).toBe('num')
    expect((ds.byName.extra_score as NumericColumn).values).toBeInstanceOf(Float64Array)
  })

  it('uses the given kinds over the contract', async () => {
    const ds = await parseSamples(fixtureParquet(), { extra_note: 'cat' })
    expect(ds.byName.extra_note?.kind).toBe('cat')
    expect((ds.byName.extra_note as CategoricalColumn).values).toEqual(['unknown', 'a', 'b'])
  })
})

const BASE = 'https://data.example/dashboard/v1/'

function manifest(files: Partial<Manifest['files']> = {}, rowCount = 3): Manifest {
  return {
    schema_version: 1,
    data_version: 'test',
    source: 'synthetic',
    created_at: '2026-12-18T12:00:00Z',
    row_count: rowCount,
    files: { samples: 'samples.parquet', ...files },
  }
}

function fakeFetch(files: Record<string, BodyInit | object>): typeof fetch {
  return (async (input: RequestInfo | URL) => {
    const url = String(input)
    const body = files[url]
    if (body === undefined) return new Response('missing', { status: 404 })
    if (body instanceof ArrayBuffer || typeof body === 'string') {
      return new Response(body, {
        headers: {
          'content-length': String(typeof body === 'string' ? body.length : body.byteLength),
        },
      })
    }
    return new Response(JSON.stringify(body))
  }) as typeof fetch
}

describe('createParquetLoader', () => {
  it('loads manifest, samples and lookups relative to the base URL', async () => {
    const fetchFn = fakeFetch({
      [`${BASE}manifest.json`]: manifest({
        countries: 'countries.json',
        health: 'lookups/health.json',
        columns: 'columns.json',
      }),
      [`${BASE}samples.parquet`]: fixtureParquet(),
      [`${BASE}countries.json`]: [{ iso3: 'SWE', name: 'Sweden', continent: 'Europe' }],
      [`${BASE}lookups/health.json`]: {
        groups: [{ id: 'unknown', label: 'Unknown' }],
        labels: [{ label: 'unknown', group: 'unknown' }],
      },
      [`${BASE}columns.json`]: [
        {
          name: 'extra_note',
          label: 'Note',
          kind: 'cat',
          group: 'other',
          filter: 'none',
          default_visible: false,
        },
      ],
    })
    const stages: string[] = []
    const data = await createParquetLoader({ baseUrl: BASE.slice(0, -1), fetch: fetchFn }).load(
      (p) => stages.push(p.stage),
    )
    expect(data.dataset.rowCount).toBe(3)
    expect(data.countries[0]?.iso3).toBe('SWE')
    expect(data.health.labels).toHaveLength(1)
    expect(data.columns?.[0]?.name).toBe('extra_note')
    expect(data.dataset.byName.extra_note?.kind).toBe('cat') // kind from columns.json
    expect(stages[0]).toBe('manifest')
    expect(stages).toContain('samples')
    expect(stages.at(-1)).toBe('parse')
  })

  it('works without optional lookups', async () => {
    const fetchFn = fakeFetch({
      [`${BASE}manifest.json`]: manifest(),
      [`${BASE}samples.parquet`]: fixtureParquet(),
    })
    const data = await createParquetLoader({ baseUrl: BASE, fetch: fetchFn }).load()
    expect(data.countries).toEqual([])
    expect(data.health).toEqual({ groups: [], labels: [] })
    expect(data.columns).toBeNull()
  })

  it('fails on HTTP errors', async () => {
    const loader = createParquetLoader({ baseUrl: BASE, fetch: fakeFetch({}) })
    await expect(loader.load()).rejects.toThrow(/HTTP 404/)
  })

  it('fails when the row count does not match the manifest', async () => {
    const fetchFn = fakeFetch({
      [`${BASE}manifest.json`]: manifest({}, 99),
      [`${BASE}samples.parquet`]: fixtureParquet(),
    })
    await expect(createParquetLoader({ baseUrl: BASE, fetch: fetchFn }).load()).rejects.toThrow(
      /manifest says 99/,
    )
  })
})

describe('createParquetLoader in versioned mode (bucket prefix)', () => {
  const PREFIX = 'http://localhost:4566/gutmap-dev/dashboard/'

  it('reads current.json and loads files from the versioned prefix', async () => {
    const current = { ...manifest({ countries: 'countries.json' }), data_version: 'v 2' }
    const fetchFn = fakeFetch({
      [`${PREFIX}current.json`]: current,
      [`${PREFIX}v%202/samples.parquet`]: fixtureParquet(),
      [`${PREFIX}v%202/countries.json`]: [{ iso3: 'SWE', name: 'Sweden', continent: 'Europe' }],
    })
    const data = await createParquetLoader({
      baseUrl: PREFIX.slice(0, -1),
      versioned: true,
      fetch: fetchFn,
    }).load()
    expect(data.manifest.data_version).toBe('v 2')
    expect(data.dataset.rowCount).toBe(3)
    expect(data.countries).toHaveLength(1)
  })

  it('falls back to manifest.json when there is no current.json', async () => {
    const fetchFn = fakeFetch({
      [`${PREFIX}manifest.json`]: manifest(),
      [`${PREFIX}samples.parquet`]: fixtureParquet(),
    })
    const data = await createParquetLoader({
      baseUrl: PREFIX,
      versioned: true,
      fetch: fetchFn,
    }).load()
    expect(data.dataset.rowCount).toBe(3)
  })

  it('does not read current.json in plain mode', async () => {
    const urls: string[] = []
    const inner = fakeFetch({
      [`${BASE}manifest.json`]: manifest(),
      [`${BASE}samples.parquet`]: fixtureParquet(),
    })
    const fetchFn = ((input: RequestInfo | URL) => {
      urls.push(String(input))
      return inner(input)
    }) as typeof fetch
    await createParquetLoader({ baseUrl: BASE, fetch: fetchFn }).load()
    expect(urls.some((u) => u.endsWith('current.json'))).toBe(false)
  })

  it('reports other HTTP errors on current.json', async () => {
    const fetchFn = (async () => new Response('boom', { status: 500 })) as typeof fetch
    const loader = createParquetLoader({ baseUrl: PREFIX, versioned: true, fetch: fetchFn })
    await expect(loader.load()).rejects.toThrow(/current\.json: HTTP 500/)
  })
})

describe('network errors', () => {
  it('names the URL and suggests CORS when fetch itself fails', async () => {
    const fetchFn = (async () => {
      throw new TypeError('Failed to fetch')
    }) as typeof fetch
    const loader = createParquetLoader({ baseUrl: BASE, versioned: true, fetch: fetchFn })
    await expect(loader.load()).rejects.toThrow(
      /could not reach https:\/\/data\.example\/dashboard\/v1\/current\.json \(Failed to fetch\).*CORS/,
    )
  })
})

describe('fetchBytes', () => {
  it('reports progress with the content length', async () => {
    const calls: [number, number | null][] = []
    const buf = await fetchBytes(fakeFetch({ 'https://x/a': 'hello' }), 'https://x/a', (l, t) =>
      calls.push([l, t]),
    )
    expect(new TextDecoder().decode(buf)).toBe('hello')
    expect(calls.at(-1)).toEqual([5, 5])
  })

  it('handles responses without a body stream or length', async () => {
    const fetchFn = (async () =>
      ({
        ok: true,
        status: 200,
        headers: new Headers(),
        body: null,
        arrayBuffer: async () => new Uint8Array([1, 2]).buffer,
      }) as unknown as Response) as typeof fetch
    const calls: [number, number | null][] = []
    const buf = await fetchBytes(fetchFn, 'https://x/b', (l, t) => calls.push([l, t]))
    expect(buf.byteLength).toBe(2)
    expect(calls).toEqual([[2, null]])
  })
})
