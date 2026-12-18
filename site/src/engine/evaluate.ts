import { addToHistogram, binLayout, histogramOf, type BinLayout } from './histogram'
import type {
  CategoricalColumn,
  Column,
  Completeness,
  Dataset,
  EvaluateOptions,
  FieldFilter,
  FilterState,
  Histogram,
  HistogramSpec,
  RangeFilter,
  Results,
  SetFilter,
} from './types'

export const DEFAULT_MAP_FIELD = 'country_iso3'
export const DEFAULT_MAP_IGNORES: readonly string[] = ['country', 'country_iso3', 'continent']
export const DEFAULT_STUDY_FIELD = 'study_accession'

/** True when the filter restricts anything (empty sets and open ranges with unknown are no-ops). */
export function isActiveFilter(filter: FieldFilter | undefined): filter is FieldFilter {
  if (!filter) return false
  if (filter.kind === 'set') return filter.values.length > 0
  return filter.min !== undefined || filter.max !== undefined || !filter.includeUnknown
}

function setMask(column: CategoricalColumn, filter: SetFilter): Uint8Array {
  const allowed = new Uint8Array(column.values.length)
  const wanted = new Set(filter.values)
  column.values.forEach((v, code) => {
    if (wanted.has(v)) allowed[code] = 1
  })
  const { codes } = column
  const mask = new Uint8Array(codes.length)
  for (let i = 0; i < codes.length; i++) mask[i] = allowed[codes[i]!]!
  return mask
}

function rangeMask(values: Float32Array | Float64Array, filter: RangeFilter): Uint8Array {
  const min = filter.min ?? -Infinity
  const max = filter.max ?? Infinity
  const unknown = filter.includeUnknown ? 1 : 0
  const mask = new Uint8Array(values.length)
  for (let i = 0; i < values.length; i++) {
    const v = values[i]!
    mask[i] = v !== v ? unknown : v >= min && v <= max ? 1 : 0
  }
  return mask
}

function buildMask(column: Column | undefined, field: string, filter: FieldFilter): Uint8Array {
  if (!column) throw new Error(`filter on unknown column ${field}`)
  if (filter.kind === 'set' && column.kind === 'cat') return setMask(column, filter)
  if (filter.kind === 'range' && column.kind === 'num') return rangeMask(column.values, filter)
  throw new Error(`a ${filter.kind} filter cannot be applied to ${column.kind} column ${field}`)
}

function filterKey(filter: FieldFilter): string {
  return filter.kind === 'set'
    ? `set:${JSON.stringify(filter.values)}`
    : `range:${filter.min ?? ''}:${filter.max ?? ''}:${filter.includeUnknown}`
}

/** Stateful engine bound to one dataset; caches per-field masks and bin layouts between calls. */
export interface FilterEngine {
  readonly dataset: Dataset
  evaluate(filters: FilterState, options?: EvaluateOptions): Results
}

export function createFilterEngine(dataset: Dataset): FilterEngine {
  const n = dataset.rowCount
  const maskCache = new Map<string, { key: string; mask: Uint8Array }>()
  const layoutCache = new Map<string, { key: string; layout: BinLayout }>()
  // One scratch buffer per active filter slot for rows that fail exactly that filter.
  const scratch: Uint32Array[] = []

  function maskFor(field: string, filter: FieldFilter): Uint8Array {
    const key = filterKey(filter)
    const hit = maskCache.get(field)
    if (hit && hit.key === key) return hit.mask
    const mask = buildMask(dataset.byName[field], field, filter)
    maskCache.set(field, { key, mask })
    return mask
  }

  function layoutFor(column: Column & { kind: 'num' }, spec?: HistogramSpec): BinLayout {
    const key = JSON.stringify(spec ?? {})
    const hit = layoutCache.get(column.name)
    if (hit && hit.key === key) return hit.layout
    const layout = binLayout(column, spec)
    layoutCache.set(column.name, { key, layout })
    return layout
  }

  function evaluate(filters: FilterState, options: EvaluateOptions = {}): Results {
    const t0 = performance.now()
    const mapField = options.mapField ?? DEFAULT_MAP_FIELD
    const mapIgnores = new Set(options.mapIgnores ?? DEFAULT_MAP_IGNORES)
    const studyField = options.studyField ?? DEFAULT_STUDY_FIELD

    // 1. Per-field pass masks for active filters.
    const fields: string[] = []
    const masks: Uint8Array[] = []
    const mapRelevant: boolean[] = []
    for (const [field, filter] of Object.entries(filters)) {
      if (!isActiveFilter(filter)) continue
      fields.push(field)
      masks.push(maskFor(field, filter))
      mapRelevant.push(!mapIgnores.has(field))
    }
    const k = fields.length
    while (scratch.length < k) scratch.push(new Uint32Array(n))
    const singleFailLen = new Uint32Array(k)

    const mapColumn = dataset.byName[mapField]
    const mapCodes = mapColumn?.kind === 'cat' ? mapColumn.codes : null
    const map = new Uint32Array(mapColumn?.kind === 'cat' ? mapColumn.values.length : 0)

    // 2. One pass over rows: count failed filters. 0 → selected; exactly 1 → counts towards
    //    that field's facet; no failure outside mapIgnores → counts towards the map.
    const selectionBuf = new Uint32Array(n)
    let selected = 0
    if (k === 0) {
      for (let i = 0; i < n; i++) selectionBuf[i] = i
      selected = n
      if (mapCodes) for (let i = 0; i < n; i++) map[mapCodes[i]!]!++
    } else {
      for (let i = 0; i < n; i++) {
        let fails = 0
        let last = 0
        let mapFails = 0
        for (let j = 0; j < k; j++) {
          if (masks[j]![i] === 0) {
            fails++
            last = j
            if (mapRelevant[j]) mapFails++
          }
        }
        if (fails === 0) selectionBuf[selected++] = i
        else if (fails === 1) scratch[last]![singleFailLen[last]!++] = i
        if (mapCodes && mapFails === 0) map[mapCodes[i]!]!++
      }
    }
    const selection = selectionBuf.slice(0, selected)

    // 3. Column-wise aggregation over the selection (+ single-fail rows for facets).
    const counts: Record<string, Uint32Array> = {}
    const facets: Record<string, Uint32Array> = {}
    const histograms: Record<string, Histogram> = {}
    const rangeFacets: Record<string, Histogram> = {}
    const completeness: Record<string, Completeness> = {}

    for (const column of dataset.columns) {
      const j = fields.indexOf(column.name)
      if (column.kind === 'cat') {
        const c = new Uint32Array(column.values.length)
        const codes = column.codes
        for (let s = 0; s < selected; s++) c[codes[selection[s]!]!]!++
        counts[column.name] = c
        if (j >= 0) {
          const f = c.slice()
          const rows = scratch[j]!
          const len = singleFailLen[j]!
          for (let s = 0; s < len; s++) f[codes[rows[s]!]!]!++
          facets[column.name] = f
        } else {
          facets[column.name] = c
        }
        const unknown = c[column.unknownCode]!
        completeness[column.name] = { known: selected - unknown, unknown }
      } else if (column.kind === 'num') {
        const layout = layoutFor(column, options.histograms?.[column.name])
        const h = histogramOf(layout, column.values, selection, selected)
        histograms[column.name] = h
        if (j >= 0) {
          const f: Histogram = { ...h, edges: h.edges.slice(), counts: h.counts.slice() }
          addToHistogram(layout, f, column.values, scratch[j]!, singleFailLen[j]!)
          rangeFacets[column.name] = f
        } else {
          rangeFacets[column.name] = h
        }
        completeness[column.name] = { known: selected - h.unknown, unknown: h.unknown }
      } else {
        const values = column.values
        let unknown = 0
        for (let s = 0; s < selected; s++) if (values[selection[s]!]!.length === 0) unknown++
        completeness[column.name] = { known: selected - unknown, unknown }
      }
    }

    return {
      total: n,
      selectedCount: selected,
      selection,
      counts,
      facets,
      histograms,
      rangeFacets,
      completeness,
      map,
      studyCount: distinctKnown(dataset, counts, studyField),
      countryCount: distinctKnown(dataset, counts, mapField),
      elapsedMs: performance.now() - t0,
    }
  }

  return { dataset, evaluate }
}

/** Number of known (non-`unknown`) codes with at least one selected row. */
function distinctKnown(
  dataset: Dataset,
  counts: Record<string, Uint32Array>,
  field: string,
): number {
  const column = dataset.byName[field]
  const c = counts[field]
  if (column?.kind !== 'cat' || !c) return 0
  let distinct = 0
  for (let code = 0; code < c.length; code++) {
    if (code !== column.unknownCode && c[code]! > 0) distinct++
  }
  return distinct
}

/** One-shot evaluation (no caching). Prefer `createFilterEngine` for repeated updates. */
export function evaluate(
  dataset: Dataset,
  filters: FilterState,
  options?: EvaluateOptions,
): Results {
  return createFilterEngine(dataset).evaluate(filters, options)
}

/** Distinct typed-array buffers of a result, for `postMessage` transfer lists. */
export function transferables(results: Results): ArrayBuffer[] {
  const seen = new Set<ArrayBuffer>()
  const add = (a: { buffer: ArrayBufferLike }) => {
    if (a.buffer instanceof ArrayBuffer) seen.add(a.buffer)
  }
  add(results.selection)
  add(results.map)
  for (const a of Object.values(results.counts)) add(a)
  for (const a of Object.values(results.facets)) add(a)
  for (const h of [...Object.values(results.histograms), ...Object.values(results.rangeFacets)]) {
    add(h.counts)
    add(h.edges)
  }
  return [...seen]
}
