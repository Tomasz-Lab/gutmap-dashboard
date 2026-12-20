import { describe, expect, it, vi } from 'vitest'
import { fetchSummary, type Summary } from './summary'

const SUMMARY: Summary = {
  schema_version: 1,
  data_version: 'synthetic-2026-12-18',
  source: 'synthetic',
  samples: 5000,
  studies: 40,
  countries: 26,
  continents: 6,
  per_country: [{ iso3: 'DEU', name: 'Germany', continent: 'Europe', samples: 1169, studies: 7 }],
  unknown_country_samples: 2,
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status })
}

/** A fake fetch serving `routes` (absolute URL → response factory); anything else is a 404. */
function fakeFetch(routes: Record<string, () => Response>) {
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    return routes[url]?.() ?? new Response('not found', { status: 404 })
  }) as unknown as typeof fetch & ReturnType<typeof vi.fn>
}

const manifest = (files: Record<string, string>, version = 'synthetic-2026-12-18') => ({
  schema_version: 1,
  data_version: version,
  files: { samples: 'samples.parquet', ...files },
})

describe('fetchSummary', () => {
  it('reads the file listed in the bundled manifest', async () => {
    const fetchFn = fakeFetch({
      'http://localhost:3000/data/manifest.json': () => json(manifest({ summary: 'summary.json' })),
      'http://localhost:3000/data/summary.json': () => json(SUMMARY),
    })
    await expect(fetchSummary({ baseUrl: '/data/', versioned: false }, fetchFn)).resolves.toEqual(
      SUMMARY,
    )
  })

  it('reads current.json and the versioned folder on S3', async () => {
    const base = 'https://bucket.example/dashboard/'
    const fetchFn = fakeFetch({
      [`${base}current.json`]: () => json(manifest({ summary: 'summary.json' }, 'real v1')),
      [`${base}real%20v1/summary.json`]: () => json({ ...SUMMARY, source: 'real' }),
    })
    const summary = await fetchSummary({ baseUrl: base, versioned: true }, fetchFn)
    expect(summary?.source).toBe('real')
  })

  it('falls back to manifest.json when the prefix has no current.json', async () => {
    const base = 'https://bucket.example/dashboard/'
    const fetchFn = fakeFetch({
      [`${base}manifest.json`]: () => json(manifest({ summary: 'summary.json' })),
      [`${base}summary.json`]: () => json(SUMMARY),
    })
    await expect(fetchSummary({ baseUrl: base, versioned: true }, fetchFn)).resolves.toEqual(
      SUMMARY,
    )
  })

  it('resolves to null for a build without summary.json', async () => {
    const fetchFn = fakeFetch({
      'http://localhost:3000/data/manifest.json': () => json(manifest({})),
    })
    await expect(fetchSummary({ baseUrl: '/data/', versioned: false }, fetchFn)).resolves.toBe(null)
  })

  it('rejects on HTTP errors', async () => {
    const fetchFn = fakeFetch({
      'https://b.example/current.json': () => json({}, 500),
    })
    await expect(
      fetchSummary({ baseUrl: 'https://b.example/', versioned: true }, fetchFn),
    ).rejects.toThrow('HTTP 500')
  })
})
