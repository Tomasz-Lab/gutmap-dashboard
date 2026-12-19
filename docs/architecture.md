# Architecture: data loading and filter engine

How the site turns the static data files into counts, histograms and a map on every filter change. Design decision: [ADR 0004](adr/0004-parquet-and-web-worker-filter-engine.md). Data contract: [`docs/data/output-schema.md`](data/output-schema.md).

## Data flow

```
main thread                                   Web Worker (site/src/worker/engine.worker.ts)
-----------                                   ---------------------------------------------
createEngineClient(baseUrl)
  .load(onProgress) ── load ──────────────▶   DataLoader.load()
                                                fetch manifest.json
                                                fetch samples.parquet (byte progress) + lookups
                                                hyparquet → column model (Dataset)
                    ◀── progress … loaded ──   createFilterEngine(dataset)
  .setFilters(f)    ── setFilters ─────────▶   engine.evaluate(f, options)
                    ◀── results (transferred) ─
```

- Everything heavy (download, Parquet parsing, filtering) runs in the worker; the main thread only renders.
- The data location comes from `resolveDataSource()` (`site/src/state/dataSource.ts`): `<BASE_URL>data/` (bundled, reads `manifest.json`) unless the build sets `VITE_DATA_URL` to a bucket prefix, which is read through `current.json` (versioned mode, see the data contract).
- `baseUrl` is resolved against the page (`document.baseURI`) before it is posted, because inside the worker relative URLs resolve against the worker script. It points at the directory with `manifest.json` (bundled `data/`, local moto S3 or AWS S3, ADR 0008); all other files are resolved relative to the manifest.

## Code layout

| Path | Content |
| --- | --- |
| `site/src/engine/types.ts` | column model, `FilterState`, `EvaluateOptions`, `Results` |
| `site/src/engine/dataset.ts` | column builders, `createDataset`, the contract's column kinds |
| `site/src/engine/evaluate.ts` | `createFilterEngine`, `evaluate`, `isActiveFilter`, `transferables` |
| `site/src/engine/histogram.ts` | bin layouts (linear, fixed width, log) |
| `site/src/engine/topn.ts` | `topN` helper: top N + `other` + `unknown` |
| `site/src/worker/loader.ts` | `DataLoader` interface, `createParquetLoader`, `parseSamples`, `fetchBytes` |
| `site/src/worker/protocol.ts` | worker message types |
| `site/src/worker/handler.ts` | worker-side message handling (testable without a Worker) |
| `site/src/worker/engine.worker.ts` | worker entry, binds the handler to `self` |
| `site/src/worker/client.ts` | `createEngineClient` for the main thread |
| `site/src/state/` | UI state: `DashboardProvider`, `useDashboard()`, `resolveDataSource` |
| `site/src/components/status/` | loading bar and load-error alert (`DataStatus`) |

The engine is pure TypeScript (no React, no DOM) and is tested directly in Node.

## Column model

| Kind | Storage | Unknown |
| --- | --- | --- |
| `cat` | `codes: Uint16Array` (one per row) + `values: string[]` (code → value) | the value `unknown`, always present at `unknownCode` (0); null / `''` from the file also map to it |
| `num` | `Float32Array`; `Float64Array` for int64/double columns (`read_count`, `base_count`) | `NaN` |
| `id`, `text` | `string[]` | `''` |

Column kinds come from `columns.json` when the build has it, else from `CONTRACT_COLUMN_KINDS` (a copy of the contract table); columns in neither are inferred from the Parquet type (strings → `text`, numbers → `num`).

## Filters

```ts
type FieldFilter =
  | { kind: 'set'; values: string[] } // OR within the field; [] = no filter
  | { kind: 'range'; min?: number; max?: number; includeUnknown: boolean }
type FilterState = Record<string, FieldFilter> // AND across fields
```

- Set filters apply to `cat` columns, range filters to `num` columns; anything else throws.
- Range bounds are inclusive and optional. Unknown rows pass only with `includeUnknown: true`. A range with no bounds and `includeUnknown: false` is active (it drops unknowns); with `includeUnknown: true` it is no filter.
- A set filter whose values are not in the data selects nothing (it is not "no filter").
- `unknown` is a normal value of every categorical, so it can be selected and is always counted.

## Results

`engine.evaluate(filters, options) → Results`:

| Field | Meaning |
| --- | --- |
| `total`, `selectedCount` | dataset rows, rows passing every filter |
| `selection` | ascending row indices of the selection (`Uint32Array`) |
| `counts[col]` | categorical: selected rows per code (plots) |
| `facets[col]` | categorical: rows per code under every filter **except the column's own** (filter option counts); the same array as `counts[col]` when the column is not filtered |
| `histograms[col]` | numeric: histogram of the selection (`edges`, `counts`, `unknown`) |
| `rangeFacets[col]` | numeric: histogram under every filter except the column's own (range sliders) |
| `completeness[col]` | every column: known / unknown in the selection |
| `map` | rows per `country_iso3` code under every filter except `country`, `country_iso3`, `continent` (spec: the map ignores the country filter) |
| `studyCount`, `countryCount` | distinct known `study_accession` / `country_iso3` in the selection |
| `elapsedMs` | time spent in `evaluate` |

`EvaluateOptions` sets histogram bins per column (`{ scale, bins, binWidth, domain }`; default 20 linear bins over the full-data range, log bins for `read_count` / `base_count`), and can change the map column, the filters the map ignores and the study column. Bin edges are fixed per column (from the whole dataset), so histograms do not jump while filtering.

`topN(values, counts, n)` turns `counts` or `facets` into bars: top `n`, then `other`, then `unknown` (never folded into `other`).

## Algorithm and performance

1. For each active filter, a `Uint8Array` pass mask over all rows (set filter: a lookup table indexed by code; range: one comparison per row). Masks are cached per field and reused until that field's filter changes, so a typical update rebuilds one mask.
2. One pass over the rows counts failed filters per row: 0 → selected; exactly 1 → the row goes into the scratch list of that filter's field (it counts towards that field's facet only); no failures outside the map-ignored fields → counted into the map.
3. Column-wise counting over the selection, then facets = selection counts + the field's single-failure rows.

There is no per-row object allocation; scratch buffers are reused, result arrays are fresh on each call so they can be transferred (`transferables(results)`) to the main thread at zero copy cost.

Benchmark (`site/src/engine/benchmark.test.ts`, 100k synthetic rows × 27 columns, up to 8 active filters, one filter changed per update): median ~2–3 ms, worst ~17 ms on an Apple-silicon laptop. CI asserts a loose 150 ms median so shared runners are not flaky; the test logs the measured times.

## Worker protocol

```ts
type WorkerRequest =
  | { type: 'load'; id: number; baseUrl: string; versioned?: boolean }
  | { type: 'setFilters'; id: number; filters: FilterState; options?: EvaluateOptions }
type WorkerResponse =
  | { type: 'progress'; id: number; progress: LoadProgress } // stage: manifest | samples | lookups | parse
  | { type: 'loaded'; id: number; info: DatasetInfo } // manifest, rowCount, columns (dictionaries, extents), lookups, loadMs
  | { type: 'results'; id: number; results: Results }
  | { type: 'error'; id: number; message: string }
```

`createEngineClient(baseUrl, { versioned })` wraps this: `load(onProgress) → Promise<DatasetInfo>`, `setFilters(filters, options) → Promise<Results | null>` (resolves `null` if a newer `setFilters` was sent before the results arrived, so stale results are never rendered), `terminate()`. A worker crash rejects all pending calls.

`DatasetInfo.columns[].values` are the categorical dictionaries: `counts`, `facets` and `map` are indexed by those codes.

## UI state (`site/src/state/`)

`main.tsx` wraps the app in `<DashboardProvider>`, which owns one engine client: it loads the data on mount, calls `setFilters` on every filter change (stale results are dropped by the client) and exposes everything through `useDashboard()`:

```ts
const {
  status, // 'loading' | 'ready' | 'error'; 'ready' once the first results arrived
  progress, // LoadProgress | null (stage + bytes)
  error, // load error message (status 'error'), else null
  evaluateError, // last setFilters error; the previous results stay
  datasetInfo, // DatasetInfo | null: manifest, rowCount, columns, lookups, loadMs
  columns, // Record<name, ColumnInfo>: categorical `values` (codes), numeric `extent`
  lookups, // { countries, health, columns } | null
  filters, // FilterState (only fields with a filter are present)
  results, // Results | null for `filters`
  hasActiveFilters, // some filter narrows the selection ("Reset all")
  setFieldFilter, // (field, FieldFilter | null) => void; null clears the field
  resetFilters, // () => void
  retry, // () => void: reload with a fresh worker
  source, // DataSource { baseUrl, versioned }
} = useDashboard()
```

Provider props: `source` (default `resolveDataSource()`), `createClient` (tests pass an in-process fake, see `site/src/test/dashboardClient.ts`), `evaluateOptions` (histogram bins etc.; pass a memoised object) and `initialFilters` (default: the filters in the page URL; pass `{}` to ignore the URL). When the data are loaded, filters that do not fit them are dropped (`sanitizeFilters`: set values missing from the column's dictionary, unknown columns, wrong kinds), so a stale or hand-edited URL cannot select nothing by accident. Widgets read `results.facets[col]` / `rangeFacets[col]` with `columns[col].values`, plots read `counts` / `histograms`, the map reads `results.map` with `columns.country_iso3.values` and `lookups.countries`.

## Filters in the URL

`useUrlFilterSync()` (mounted once, by `FilterSidebar`) writes every filter change into the query string with `history.replaceState`, debounced by 300 ms, so dragging a slider does not flood the history; on `popstate` it restores the filters of that entry. `DashboardProvider` reads the URL on start. Codec: `site/src/state/urlFilters.ts` (pure, unit tested).

```
?v=1&age=20-60~u&sex=female,unknown&country=DEU,USA&health=population-based%20cohort&depth=1000000-
```

- `v=1` is the format version and is written only when a filter is set; a URL without it or with another version is ignored.
- One short key per field: `age` (`age_years`), `sex`, `bmi`, `continent`, `country` (`country_iso3`), `health` (`health_label`), `abx` (`antibiotics`), `study` (`study_accession`), `depth` (`read_count`). Only these keys are read; other fields are not written.
- Set filters: values joined by `,`, each value percent-encoded (`encodeURIComponent`, so a `,` inside a value is `%2C`).
- Range filters: `min-max`, an open side left empty (`20-`, `-60`); the suffix `~u` keeps rows with an unknown value. `age=-` means "known age only"; a range with no bounds and `~u` is no filter and is not written.
- Reading is forgiving: unknown keys, malformed ranges and undecodable values are skipped, the first of a repeated key wins, reversed bounds are swapped, and values that are not in the data are dropped once the data are loaded. Parameters that are not ours are kept when the URL is rewritten.

The country filter is one `country_iso3` set: ticking a continent in the sidebar ticks all its countries (there is no separate `continent` filter in the UI), and the map toggles the same field. The map ignores it (`mapIgnores`), so all countries stay visible.

## Swapping the loader

The worker only needs something that implements

```ts
interface DataLoader {
  load(onProgress?: (p: LoadProgress) => void): Promise<LoadedData> // { manifest, dataset, countries, health, columns }
}
```

To use another format (Arrow IPC, DuckDB-WASM export, …) write a new loader that builds the same `Dataset` with the column builders in `engine/dataset.ts`, and pass it to `createWorkerHandler` in `engine.worker.ts`. The engine, protocol and UI stay unchanged. Replacing the engine itself (e.g. with DuckDB-WASM) means implementing `FilterEngine.evaluate` with the same `Results`.

## Known limits

- hyparquet decodes only SNAPPY and uncompressed Parquet out of the box. The contract says zstd, so either the pipeline writes snappy or the site adds `hyparquet-compressors` and passes it as `compressors` to `createParquetLoader`.
- Categoricals are limited to 65,535 distinct values (`Uint16Array` codes).
