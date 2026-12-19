// getRows / exportSelection through the real client and handler (in-process worker).
import { describe, expect, it } from 'vitest'
import { inProcessClient } from '../test/dashboardClient'

describe('engine client row queries', () => {
  it('returns rows of the latest selection, sorted in the worker', async () => {
    const client = inProcessClient()
    await client.load()
    await client.setFilters({})
    const page = await client.getRows!({
      offset: 0,
      limit: 10,
      columns: ['run_accession', 'age_years'],
      sort: { column: 'age_years', dir: 'asc' },
    })
    expect(page).toEqual({
      offset: 0,
      total: 3,
      rows: [
        ['SRRSYN3', 2],
        ['SRRSYN1', 31.5],
        ['SRRSYN2', null],
      ],
    })
  })

  it('drops rows and exports of a superseded selection', async () => {
    const client = inProcessClient()
    await client.load()
    void client.setFilters({})
    const stale = client.getRows!({ offset: 0, limit: 10, columns: ['run_accession'] })
    const staleExport = client.exportSelection!({ format: 'ids-txt' })
    const latest = client.setFilters({ sex: { kind: 'set', values: ['male'] } })
    const fresh = client.getRows!({ offset: 0, limit: 10, columns: ['run_accession'] })
    expect(await stale).toBeNull()
    expect(await staleExport).toBeNull()
    expect((await latest)?.selectedCount).toBe(1)
    expect((await fresh)?.rows).toEqual([['SRRSYN2']])
  })

  it('exports the selection as UTF-8 bytes', async () => {
    const client = inProcessClient()
    await client.load()
    await client.setFilters({ sex: { kind: 'set', values: ['female', 'unknown'] } })
    const file = await client.exportSelection!({
      format: 'metadata-csv',
      columns: ['run_accession', 'country_iso3'],
    })
    expect(file?.rowCount).toBe(2)
    expect(new TextDecoder().decode(file!.buffer)).toBe(
      'run_accession,country_iso3\r\nSRRSYN1,SWE\r\nSRRSYN3,USA\r\n',
    )
  })

  it('rejects queries before the first results and on unknown columns', async () => {
    const client = inProcessClient()
    await client.load()
    await expect(client.getRows!({ offset: 0, limit: 1, columns: [] })).rejects.toThrow(
      /before the first results/,
    )
    await client.setFilters({})
    await expect(client.getRows!({ offset: 0, limit: 1, columns: ['nope'] })).rejects.toThrow(
      /unknown column/,
    )
  })
})
