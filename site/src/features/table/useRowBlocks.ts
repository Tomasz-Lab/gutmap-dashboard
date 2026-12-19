import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { SelectionQueries } from '../../state'
import type { CellValue, RowsSort } from '../../worker/rows'

export const BLOCK_SIZE = 200

interface Options {
  getRows: SelectionQueries['getRows']
  /** Changes whenever the selection changes (e.g. the `results` object). */
  selection: unknown
  /** Keep stable (memoise): a new array drops the cache. */
  columns: string[]
  sort: RowsSort | null
}

interface BlockCache {
  blocks: Map<number, CellValue[][]>
  inFlight: Set<number>
}

/**
 * Fetches table rows from the worker in blocks of `BLOCK_SIZE` as they scroll into view.
 * A new selection, column list or sort starts a new cache; replies for an older one are
 * ignored.
 */
export function useRowBlocks({ getRows, selection, columns, sort }: Options) {
  const cache = useMemo<BlockCache>(
    () => ({ blocks: new Map(), inFlight: new Set() }),
    // A fresh cache per state; the deps are the state, not values read here.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
    [getRows, selection, columns, sort],
  )
  const range = useRef<[number, number]>([0, 0])
  const [, setVersion] = useState(0)
  const [error, setError] = useState<{ cache: BlockCache; message: string } | null>(null)

  const fetchRange = useCallback(
    (start: number, end: number) => {
      if (!selection || columns.length === 0) return
      const lastBlock = Math.floor(Math.max(start, end - 1) / BLOCK_SIZE)
      for (let b = Math.floor(start / BLOCK_SIZE); b <= lastBlock; b++) {
        if (cache.blocks.has(b) || cache.inFlight.has(b)) continue
        cache.inFlight.add(b)
        getRows({ offset: b * BLOCK_SIZE, limit: BLOCK_SIZE, columns, sort })
          .then((page) => {
            cache.inFlight.delete(b)
            if (!page) return
            cache.blocks.set(b, page.rows)
            setVersion((v) => v + 1)
          })
          .catch((err: unknown) => {
            cache.inFlight.delete(b)
            setError({ cache, message: err instanceof Error ? err.message : String(err) })
          })
      }
    },
    [cache, getRows, selection, columns, sort],
  )

  // New cache: fetch what is in view.
  useEffect(() => fetchRange(...range.current), [fetchRange])

  const onRangeChange = useCallback(
    (start: number, end: number) => {
      range.current = [start, end]
      fetchRange(start, end)
    },
    [fetchRange],
  )

  const getRow = useCallback(
    (index: number): CellValue[] | undefined =>
      cache.blocks.get(Math.floor(index / BLOCK_SIZE))?.[index % BLOCK_SIZE],
    [cache],
  )

  return { getRow, onRangeChange, error: error?.cache === cache ? error.message : null }
}
