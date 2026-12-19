// Filter state <-> URL query string (shareable selections). Pure functions; the browser glue
// lives in `useUrlFilterSync` and `DashboardProvider`. Format: docs/architecture.md ("Filters
// in the URL").
import type { FieldFilter, FilterState, RangeFilter } from '../engine'
import type { ColumnInfo } from '../worker/protocol'

/** Version of the URL format, written as `v=1`. A URL with another version is ignored. */
export const URL_FORMAT_VERSION = 1

/** Query key of the format version. */
export const VERSION_PARAM = 'v'

/**
 * Filterable fields and their short query keys. Only these fields are read from the URL, so a
 * hand-edited URL can never filter an arbitrary column (or a column with the wrong kind).
 */
export const URL_FILTER_FIELDS = [
  { key: 'age', field: 'age_years', kind: 'range' },
  { key: 'sex', field: 'sex', kind: 'set' },
  { key: 'bmi', field: 'bmi', kind: 'range' },
  { key: 'continent', field: 'continent', kind: 'set' },
  { key: 'country', field: 'country_iso3', kind: 'set' },
  { key: 'health', field: 'health_label', kind: 'set' },
  { key: 'abx', field: 'antibiotics', kind: 'set' },
  { key: 'study', field: 'study_accession', kind: 'set' },
  { key: 'depth', field: 'read_count', kind: 'range' },
] as const satisfies readonly { key: string; field: string; kind: FieldFilter['kind'] }[]

type UrlField = (typeof URL_FILTER_FIELDS)[number]

const BY_KEY = new Map<string, UrlField>(URL_FILTER_FIELDS.map((f) => [f.key, f]))
const BY_FIELD = new Map<string, UrlField>(URL_FILTER_FIELDS.map((f) => [f.field, f]))
const OWN_KEYS = new Set<string>([VERSION_PARAM, ...BY_KEY.keys()])

/** Suffix of a range that keeps rows with an unknown value. */
const INCLUDE_UNKNOWN = '~u'
const NUM = String.raw`-?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?`
const RANGE_RE = new RegExp(`^(${NUM})?-(${NUM})?(${INCLUDE_UNKNOWN})?$`)

/** Encodes one value of a set filter (`,` separates values, so it must be escaped). */
function encodeValue(value: string): string {
  return encodeURIComponent(value)
}

/** Decodes a query component; `+` is a space in set values but an exponent sign in ranges. */
function decodeComponent(text: string, plusIsSpace = true): string | null {
  try {
    return decodeURIComponent(plusIsSpace ? text.replaceAll('+', ' ') : text)
  } catch {
    return null
  }
}

/** `min-max` with open sides left empty, plus `~u` when unknown values are kept. */
export function encodeRange(filter: RangeFilter): string {
  const lo = filter.min === undefined ? '' : String(filter.min)
  const hi = filter.max === undefined ? '' : String(filter.max)
  return `${lo}-${hi}${filter.includeUnknown ? INCLUDE_UNKNOWN : ''}`
}

/** Inverse of `encodeRange`; `null` for malformed text. Bounds out of order are swapped. */
export function decodeRange(text: string): RangeFilter | null {
  const m = RANGE_RE.exec(text)
  if (!m) return null
  let min = m[1] === undefined ? undefined : Number(m[1])
  let max = m[2] === undefined ? undefined : Number(m[2])
  if (
    (min !== undefined && !Number.isFinite(min)) ||
    (max !== undefined && !Number.isFinite(max))
  ) {
    return null
  }
  if (min !== undefined && max !== undefined && min > max) [min, max] = [max, min]
  const filter: RangeFilter = { kind: 'range', includeUnknown: m[3] !== undefined }
  if (min !== undefined) filter.min = min
  if (max !== undefined) filter.max = max
  return filter
}

/** True when the filter narrows the selection (the same rule as the engine's). */
function isActive(filter: FieldFilter): boolean {
  if (filter.kind === 'set') return filter.values.length > 0
  return filter.min !== undefined || filter.max !== undefined || !filter.includeUnknown
}

/**
 * The query parameters of the filters (`key=value` pairs, already escaped), in the fixed
 * order of `URL_FILTER_FIELDS`. Fields without a URL key and inactive filters are skipped.
 */
export function filterParams(filters: FilterState): string[] {
  const params: string[] = []
  for (const { key, field, kind } of URL_FILTER_FIELDS) {
    const filter = filters[field]
    if (!filter || filter.kind !== kind || !isActive(filter)) continue
    const value =
      filter.kind === 'set' ? filter.values.map(encodeValue).join(',') : encodeRange(filter)
    params.push(`${key}=${value}`)
  }
  return params
}

/** Splits a query string (with or without `?`) into raw `[key, value]` pairs. */
function rawParams(search: string): [string, string][] {
  const query = search.startsWith('?') ? search.slice(1) : search
  if (query === '') return []
  return query
    .split('&')
    .filter((part) => part !== '')
    .map((part) => {
      const eq = part.indexOf('=')
      return eq === -1 ? [part, ''] : [part.slice(0, eq), part.slice(eq + 1)]
    })
}

/**
 * Filters encoded in a query string. Missing or unsupported `v`, unknown keys, malformed
 * ranges and undecodable values are ignored; the first occurrence of a repeated key wins.
 * Values are not checked against the data here (see `sanitizeFilters`).
 */
export function decodeFilters(search: string): FilterState {
  const params = rawParams(search)
  const version = params.find(([key]) => key === VERSION_PARAM)?.[1]
  if (version !== String(URL_FORMAT_VERSION)) return {}
  const filters: FilterState = {}
  for (const [rawKey, raw] of params) {
    const spec = BY_KEY.get(decodeComponent(rawKey) ?? '')
    if (!spec || filters[spec.field]) continue
    if (spec.kind === 'range') {
      const range = decodeRange(decodeComponent(raw, false) ?? '')
      if (range && isActive(range)) filters[spec.field] = range
    } else {
      const values: string[] = []
      for (const part of raw.split(',')) {
        const value = decodeComponent(part)
        if (value && !values.includes(value)) values.push(value)
      }
      if (values.length > 0) filters[spec.field] = { kind: 'set', values }
    }
  }
  return filters
}

/**
 * `search` with its filter parameters replaced by `filters` (`?…`, or `''` when nothing is
 * left). Parameters that are not ours are kept, in their original order and spelling.
 */
export function replaceFilterParams(search: string, filters: FilterState): string {
  const foreign = rawParams(search)
    .filter(([key]) => !OWN_KEYS.has(decodeComponent(key) ?? key))
    .map(([key, value]) => (value === '' ? key : `${key}=${value}`))
  const own = filterParams(filters)
  const parts = own.length > 0 ? [`${VERSION_PARAM}=${URL_FORMAT_VERSION}`, ...own] : []
  const all = [...foreign, ...parts]
  return all.length > 0 ? `?${all.join('&')}` : ''
}

/** True when the field can be written to the URL. */
export function hasUrlKey(field: string): boolean {
  return BY_FIELD.has(field)
}

/**
 * `filters` made safe for the loaded data: fields whose column is missing or has the wrong
 * kind are dropped, set values that are not in the column's dictionary are dropped (a set
 * filter on unknown values would select nothing), filters left empty are removed.
 * Returns the same object when nothing changed.
 */
export function sanitizeFilters(
  filters: FilterState,
  columns: Record<string, ColumnInfo>,
): FilterState {
  let changed = false
  const out: FilterState = {}
  for (const [field, filter] of Object.entries(filters)) {
    const column = columns[field]
    if (filter.kind === 'set') {
      if (column?.kind !== 'cat') {
        changed = true
        continue
      }
      const known = new Set(column.values ?? [])
      const values = filter.values.filter((v) => known.has(v))
      if (values.length !== filter.values.length) changed = true
      if (values.length === 0) {
        if (filter.values.length > 0) changed = true
        continue
      }
      out[field] = values.length === filter.values.length ? filter : { kind: 'set', values }
    } else {
      if (column?.kind !== 'num') {
        changed = true
        continue
      }
      out[field] = filter
    }
  }
  return changed ? out : filters
}
