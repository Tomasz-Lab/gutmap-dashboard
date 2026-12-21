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
| `site/src/worker/rows.ts` | sorting, row slicing and CSV/TXT export for the table and the export bar |
| `site/src/state/queries.ts` | `getRows` / `exportSelection` exposed by `useDashboard()` |
| `site/src/state/urlFilters.ts`, `useUrlFilterSync.ts` | filter state ↔ page URL |
| `site/src/features/` | one slot per page area (`filters`, `map`, `plots`, `table`, `export`) composed by `App.tsx` |
| `site/src/features/table/tableView.ts` | visible columns (localStorage) and sort, shared by the table and the export bar |
| `site/src/components/table/` | `VirtualTable`, `ColumnPicker` |
| `site/src/components/{filters,map,plots,charts}/` | filter widgets, world map, plots, the shared lazy-loaded ECharts wrapper |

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
| `map` | rows per `country_iso3` code under every filter except `country`, `country_iso3`, `continent` (what clicking each unselected country would add; see the map rule below) |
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
  | { type: 'getRows'; id: number; offset: number; limit: number; columns: string[]; sort?: RowsSort | null }
  | { type: 'exportSelection'; id: number; format: ExportFormat; columns?: string[]; sort?: RowsSort | null }
type WorkerResponse =
  | { type: 'progress'; id: number; progress: LoadProgress } // stage: manifest | samples | lookups | parse
  | { type: 'loaded'; id: number; info: DatasetInfo } // manifest, rowCount, columns (dictionaries, extents), lookups, loadMs
  | { type: 'results'; id: number; results: Results }
  | { type: 'rows'; id: number; selectionId: number; offset: number; total: number; rows: CellValue[][] }
  | { type: 'exported'; id: number; selectionId: number; rowCount: number; buffer: ArrayBuffer }
  | { type: 'error'; id: number; message: string }
```

The worker keeps its own copy of the latest selection and the id of the `setFilters` request that produced it (`selectionId`). `getRows` returns rows `offset … offset + limit` of that selection, sorted by `sort` when given: stably, unknown values (categorical `unknown`, NaN, empty text) last in both directions, text compared numeric-aware. Cells are `string | number | null` (`null` = unknown). `exportSelection` builds the file in the worker and transfers its UTF-8 bytes:
- `ids-txt`: one `run_accession` per line, LF, no header;
- `ids-csv`, `metadata-csv`: RFC 4180, CRLF, header of column names; categorical unknown is written `unknown`, numeric unknown and empty text as an empty field; `metadata-csv` writes `columns` (all when none given). Rows follow `sort`.

`client.getRows(req)` and `client.exportSelection(req)` resolve `null` when the reply comes from a selection other than the latest `setFilters` one.

`createEngineClient(baseUrl, { versioned })` wraps this: `load(onProgress) → Promise<DatasetInfo>`, `setFilters(filters, options) → Promise<Results | null>` (resolves `null` if a newer `setFilters` was sent before the results arrived, so stale results are never rendered), `terminate()`. A worker crash rejects all pending calls.

`DatasetInfo.columns[].values` are the categorical dictionaries: `counts`, `facets` and `map` are indexed by those codes. `DatasetInfo.studies` maps study accession → `{ dataset, pmid, pubYear }`, built once in the worker from the sample columns (each field takes the most frequent known value per study, ties to the smallest); the study filter uses it to link each study to ENA and PubMed.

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
  getRows, // ({ offset, limit, columns, sort }) => Promise<RowsPage | null>; null = filters changed meanwhile
  exportSelection, // ({ format, columns, sort }) => Promise<ExportedFile | null>
} = useDashboard()
```

Provider props: `source` (default `resolveDataSource()`), `createClient` (tests pass an in-process fake, see `site/src/test/dashboardClient.ts`), `evaluateOptions` (histogram bins etc.; pass a memoised object) and `initialFilters` (default: the filters in the page URL; pass `{}` to ignore the URL). When the data are loaded, filters that do not fit them are dropped (`sanitizeFilters`: set values missing from the column's dictionary, unknown columns, wrong kinds), so a stale or hand-edited URL cannot select nothing by accident. Widgets read `results.facets[col]` / `rangeFacets[col]` with `columns[col].values`, plots read `counts` / `histograms`, the map reads `results.map` and `results.counts.country_iso3` (through `mapDisplay`) with `columns.country_iso3.values` and `lookups.countries`.

`main.tsx` passes `{ histograms: PLOT_HISTOGRAMS }` as `evaluateOptions`. The map's country clicks and the sidebar's continent → country widget share one `country_iso3` set filter (ticking a continent ticks all its countries; the UI never sets `continent`), and the map reads two arrays for that field: without a country filter it colours `results.map`; with one, `mapDisplay` (`features/map/countries.ts`) colours only the selected countries from `results.counts.country_iso3` (counts under all filters, so they match the counters) and passes the other countries' `results.map` counts as `addable` (plain land, "Click to add · N samples" in the tooltip). Map, legend domain and table all read `mapDisplay`. No extra worker work is needed. ECharts is code-split: the `WorldMap` / `PlotChart` chunks and the country geometry start downloading at page load, in parallel with the data.

`EChart` owns the accessible name (`ariaLabel`) and an optional visually hidden `description` (`aria-describedby`) with a text version of the data; ECharts' own aria component is not registered. Charts skip animations under `prefers-reduced-motion`. Charts outside the viewport (plus 200 px) do not redraw on filter changes: they keep the newest option and draw it when scrolled into view. A single `SelectionAnnouncer` (polite, debounced 600 ms) announces the selection size after each filter change (its `revision` prop is the `results` object, new on every evaluation); when the count did not change it says "Filters changed; still N of M samples selected". It stays silent at load. Only a new count is a settled change for the Download cue (`emitSelectionSettled`). Other counters are not live regions. While the data load, the figures (map, plots, table) are `inert`, because the loading status lies over them (WCAG 2.4.11).

## Filters in the URL

The dashboard lives at `?view=explore`; the site root is the landing page (ADR 0010). `view` is not a filter key, so the codec keeps it; links with `v` but no `view` get `view=explore` on load.

`useUrlFilterSync()` (mounted once, by `FilterSidebar`) writes every filter change into the query string with `history.replaceState`, debounced by 300 ms, so dragging a slider does not flood the history; on `popstate` it restores the filters of that entry. `DashboardProvider` reads the URL on start. Codec: `site/src/state/urlFilters.ts` (pure, unit tested).

```
?v=1&age=20-60~u&sex=female,unknown&country=DEU,USA&health=population-based%20cohort&depth=1000000-
```

- `v=1` is the format version and is written only when a filter is set; a URL without it or with another version is ignored.
- One short key per field: `age` (`age_years`), `sex`, `bmi`, `continent`, `country` (`country_iso3`), `health` (`health_label`), `abx` (`antibiotics`), `study` (`study_accession`), `depth` (`read_count`). Only these keys are read; other fields are not written.
- Set filters: values joined by `,`, each value percent-encoded (`encodeURIComponent`, so a `,` inside a value is `%2C`).
- Range filters: `min-max`, an open side left empty (`20-`, `-60`); the suffix `~u` keeps rows with an unknown value. `age=-` means "known age only"; a range with no bounds and `~u` is no filter and is not written.
- Reading is forgiving: unknown keys, malformed ranges and undecodable values are skipped, the first of a repeated key wins, reversed bounds are swapped, and values that are not in the data are dropped once the data are loaded. Parameters that are not ours are kept when the URL is rewritten.

The country filter is one `country_iso3` set: ticking a continent in the sidebar ticks all its countries (there is no separate `continent` filter in the UI), and the map toggles the same field. The worker's map counts ignore it (`mapIgnores`), so every country's "would add" count stays available; with a country filter the map colours only the selected countries (see above, #159).


## Landing preload

While the landing is shown, `whenIdle()` (after `load`, then `requestIdleCallback`) starts the data load in a shared engine client (`state/sharedClient.ts`, one per data source). `Root` passes `sharedClients.createClient` to `DashboardProvider`, which still mounts on every dashboard entry and reads its filters from the URL, but its client is a handle on the shared worker: `load()` reuses the running or finished load and `terminate()` only detaches. So StrictMode's remount, back/forward and re-entries do not download or parse the data again, and the worker lives for the whole page session. A failed load forgets the client; a failed preload falls back to a fresh load on entry, and Retry always starts a fresh client. The same idle callback also loads the lazy dashboard chunk (ADR 0013: both views are lazy chunks, `site/src/Root.tsx` and `site/src/viewChunks.ts`), so the landing's first load carries neither the dashboard nor ECharts. `openDashboard()` switches the view inside a View Transition (`flushSync` so the new view is captured) once that chunk is loaded (at once after the preload), instant without the API or with reduced motion; back/forward is instant. While that transition runs, `<html>` carries the class `explore-transition`, and `index.css` scopes its `::view-transition-*` rules to it: the landing dips out (200 ms, scale 1 → 0.985) and the dashboard fades in on top (170 ms after a 60 ms delay), with no `plus-lighter` cross-fade (#173).


## Landing atlas

The landing's hero (ADR 0011) is drawn by a Canvas 2D engine in the lazy landing chunk (`features/landing/atlas/`). `model.ts` joins the country geometry (`public/geo/countries-110m.json`, shared with the dashboard map) with `summary.json` and `landing.json`. `scene.ts` lays it out for the canvas size (projected rings, land cells, colonies, intro schedule; pure and seeded, rebuilt on resize). `engine.ts` owns the camera (semantic zoom ×1–90), input, hit testing and the rAF loop, which is paused when the tab is hidden or the figure is off-screen and drawn on demand under reduced motion. React (`AtlasFigure.tsx`) renders the chrome from engine callbacks (`onIntro`, `onLevel`, `onHover`, `onSelect`, `onOpen`, `onLayout`). The counters read the intro totals from a small external store. Every way into the dashboard goes through one opener (`explore.ts`, #173). It plays the atlas sheen first (`atlas/sheen.ts`, 560 ms with the button's ease; from the left for Start exploring, from the selection for a country, study or sample; none for Table 1), then calls `openDashboard()`. It navigates once per visit: double clicks and repeated Enter are ignored until `popstate`. The sheen resolves on a timer, not on frames, and resolves at once under reduced motion or when the figure is not visible. Click → dashboard is about 860 ms.

## Swapping the loader

The worker only needs something that implements

```ts
interface DataLoader {
  load(onProgress?: (p: LoadProgress) => void): Promise<LoadedData> // { manifest, dataset, countries, health, columns }
}
```

To use another format (Arrow IPC, DuckDB-WASM export, …) write a new loader that builds the same `Dataset` with the column builders in `engine/dataset.ts`, and pass it to `createWorkerHandler` in `engine.worker.ts`. The engine, protocol and UI stay unchanged. Replacing the engine itself (e.g. with DuckDB-WASM) means implementing `FilterEngine.evaluate` with the same `Results`.

## Ask: filter intents

Phase 8 lets a model running in the browser set the filters from an English question. The model never touches `FilterState` directly: it writes a small list of operations, which `site/src/features/ask/intent/` (pure TypeScript, unit tested, issue #114) checks against the loaded data and applies as a diff. Numbers on screen are always computed by the dashboard.

```ts
{ "ops": Op[], "reply": string }
type Op =
  | { op: 'set' | 'add' | 'remove' | 'exclude'; field: SetField; values: string[] }
  | { op: 'range'; field: 'age' | 'bmi' | 'depth'; min?: number; max?: number; includeUnknown?: boolean }
  | { op: 'clear'; field: IntentField }
  | { op: 'reset' }
```

| Intent field | Filter field | Values |
| --- | --- | --- |
| `age`, `bmi`, `depth` | `age_years`, `bmi`, `read_count` | numbers (years, kg/m², reads) |
| `sex`, `antibiotics` | `sex`, `antibiotics` | dictionary values |
| `country` | `country_iso3` | ISO3 codes |
| `continent` | `country_iso3` | continent names; expand to their countries in the data (the UI has no continent filter) |
| `health` | `health_label` | health labels |
| `health_group` | `health_label` | `health.json` group ids; expand to their labels in the data |
| `study` | `study_accession` | accessions |

Semantics (`applyOps(state, ops, vocab)`, operations in order, untouched fields keep their filters):

- `set` selects exactly the values; `add` / `remove` change the current selection; `remove` on a field without a filter, and `exclude`, select everything else, **keeping `unknown`** (the dashboard never hides unknown silently). An empty selection clears the field, like unticking the last box.
- `range` replaces the field's range. `includeUnknown` defaults to **`false`**: "older than 60" means known age > 60 (most ages and BMIs are unknown). The chip shows "no unknown", and the confirmation says "unknown excluded".
- `clear` removes one field (`continent` clears the country filter, `health_group` the health filter); `reset` removes all.
- The result always goes through `sanitizeFilters`, so it only holds fields and values that exist in the data.

`createVocabulary(columns, lookups, studies?)` builds, once per dataset, the allowed values, display names, numeric extents and synonyms. `validateIntent(raw, vocab)` takes the raw model output (JSON text, also inside a Markdown fence, or a parsed value) and returns `{ ok, ops, reply, errors }`: unknown operations, fields and values are dropped with a reason; values are mapped case-insensitively to the canonical value (names, aliases and abbreviations: `Germany`/`German` → `DEU`, `IBD` → the three IBD labels, `SynthStudy05_2022` → `PRJSYN0005`); numbers may be text (`"10M"`); reversed bounds are swapped; a bound at or beyond the end of the data becomes open (`0–17` → `≤ 17`, one canonical form), a range entirely outside the data is dropped; at most 16 operations; consecutive duplicates are removed. Only `ops` from this result may reach `applyOps`, so invalid output can never reach the filters (fuzz-tested). `describeOps(ops, vocab)` gives the one-sentence confirmation shown to the user, built from the operations, not from the model's wording. `stateToOps(state)` writes a state as operations (to show the model the current filters).

`buildIntentSchema(vocab, { variant })` is the JSON Schema (draft 2020-12 subset: `type`, `enum`, `const`, `anyOf`, `required`, `additionalProperties`, `minItems`/`maxItems`, `minimum`/`maximum`, `maxLength`; no `$ref`, `if/then` or `patternProperties`) for constrained decoding: one `anyOf` branch per set field with its values as an `enum`, one per range field with bounds from the data, plus `clear` and `reset`. On the synthetic data the full schema is 4.5 kB (26 countries, 27 health labels, 40 studies); on the real data expect ~10–20 kB (≈ 70–200 countries, hundreds of studies). The `compact` variant (3.1 kB, values as plain strings) is for engines where the enums make the grammar slow; the validator then does the value check. Engines may ignore parts of a schema, so validation is always required.

`namedValues(vocab, text)` / `namedLine` (#115) match the word n-grams of a question (longest first, plural `s` dropped, "us" only after the/from/in) against names and aliases and list the exact values it names, e.g. `"ibd" -> health: Crohn's disease | ulcerative colitis | inflammatory bowel disease`; "healthy" gives healthy + control. Study names also match without a trailing year (`QinJ_2012` → `QinJ`) when only one study has that base. Value lists in the schema have `maxItems` (the number of values), which stops repetition loops.

`vocabularyHints(vocab, question?, { named? })` is compact prompt text: fields and units, countries with aliases, continents, health groups and synonyms, age words, studies and the rules above. With a question, only entries it mentions are kept (6 kB in full on the synthetic data, about 1 kB for a typical question, since the fields and rules are always included). Synonym tables live in `intent/aliases.ts`:

| Words | Mapping |
| --- | --- |
| infants, babies, newborns | age ≤ 2 |
| children, kids, paediatric | age ≤ 17 |
| teenagers, adolescents | age 13–19 |
| adults | age ≥ 18 |
| young adults | age 18–35 |
| middle-aged | age 40–64 |
| elderly, older adults, seniors | age ≥ 65 |
| IBD | Crohn's disease + ulcerative colitis + inflammatory bowel disease (not liver cirrhosis) |
| healthy, controls | healthy + control (a prompt rule for "healthy", since `healthy` is itself a label) |
| diabetes | type 1 + type 2 diabetes (T1D, T2D map to one each) |
| CRC, UC, CD, PD, MS, CDI, CF, MetS, … | one label each |
| cancer, infection, metabolic, neurological, … | the health group |
| obese, obesity | the `obesity` label; BMI only when "BMI" is said |
| women / men (girls, boys, …) | `female` / `male` |
| "not on antibiotics", antibiotic-free | `antibiotics = no`; "except X" / "excluding X" → `exclude` |
| missing, not reported, n/a | `unknown` |

The eval set and harness that measure a model against these rules are in `site/src/features/ask/eval/` (issue #113).

### Ask eval

`site/src/features/ask/eval/` (issue #113) measures a model against these rules on the synthetic dictionaries (`intent/__fixtures__/synthetic.json`, regenerate when `data/synthetic` changes):

- `questions.json`: 102 single-turn English questions (`{ id, q, tags, start?, expected }`) and 20 conversations of 3–4 turns (`{ id, tags, turns: [{ q, expected }] }`). `expected` is the resulting `FilterState`; tags cover countries, continents, health labels and groups, abbreviations and synonyms, sex, antibiotics, age words and ranges, BMI, depth, studies, negations, unknown handling, clear/reset and follow-ups. A test checks that every expected state is a fixed point of `sanitizeFilters` and uses only URL filter fields.
- `runEval(model, set, vocab)`: `model` is `(question, state, history) => Promise<rawOutput>`. Each answer goes through `validateIntent` + `applyOps` exactly as in the app (valid operations are applied even when others are rejected) and the state is compared after `canonicalState` (inactive filters dropped, set values sorted). Conversations are cascaded: each turn starts from the state the model's previous answer produced. The report gives single-turn exact match, per-turn and whole-conversation exact match for conversations, the invalid-output rate (any validation error, bad JSON or a thrown error) and per-field accuracy over the fields set in either state; `formatReport` prints it with the failures.
- `baselineModel.ts`: a baseline prompt (instructions + `vocabularyHints` filtered by the conversation + current filters as `stateToOps` + history) and an `AskModel` for any OpenAI-compatible `/v1/chat/completions` server with JSON-schema output. It is not used by the app; the LLM worker (#115) owns the production prompt and can plug its own `AskModel` into `runEval` (in Node, or in a browser from Playwright).
- Real models are measured with an opt-in Vitest file that CI skips:

  ```sh
  VITE_ASK_EVAL_URL=http://localhost:11434/v1 VITE_ASK_EVAL_MODEL=qwen2.5:1.5b \
    pnpm -C site exec vitest run src/features/ask/eval/live.test.ts --silent=false
  ```

  Optional: `VITE_ASK_EVAL_SCHEMA=full|compact|none`, `VITE_ASK_EVAL_ONLY=<regex on case ids>`.

### Ask panel

The panel (issues #116, #117; UX in `docs/spec.md`, "Ask mode") lives in `site/src/features/ask/`:

| File | Chunk | Role |
| --- | --- | --- |
| `entry.ts`, `AskEntry.tsx` | dashboard | `askModelKind(search)` and the Ask toggle at the top of the filter column (`App.tsx` puts it in the `filters` slot). Renders nothing unless a model is offered; `lazy`-loads the panel on the first click |
| `AskPanel.tsx` | `AskPanel-*.js` (lazy, budget `ask`) | builds the `Vocabulary` from `datasetInfo`, gets the model and renders `AskPanelBody`: consent, download, question box, examples, conversation |
| `conversation.ts` | ask | pure reducer of turns, `buildRequest`, `resolveAnswer`, `applyFilterState`, `explainErrors` |
| `model.ts`, `models.ts` | ask | the `AskModel` interface and `getAskModel(kind, vocab)` (one model per page, kept when the panel closes) |
| `fakeModel.ts` | `fakeModel-*.js` (lazy) | rule-based fake for tests, e2e and demos |

```ts
type ModelState = 'unsupported' | 'idle' | 'downloading' | 'ready' | 'error'
interface ModelStatus { state: ModelState; progress?: number; sizeBytes?: number; cached?: boolean; message?: string }
interface AskRequest {
  question: string
  history: { question: string; output: string; confirmation: string }[] // last 6 turns
  currentOps: Op[]  // stateToOps(current filters)
  hints: string     // vocabularyHints(vocab, question + earlier questions, { named: false })
  named?: string    // namedLine(vocab, question): exact values the question names (deterministic pre-matching)
  schema: JsonSchema // buildIntentSchema(vocab)
}
interface AskModel {
  status(): ModelStatus
  load(onProgress: (p: { loadedBytes: number; totalBytes: number }) => void, signal?: AbortSignal): Promise<void>
  generate(request: AskRequest, signal?: AbortSignal): Promise<string> // raw JSON text
  dispose(): void
  remove?(): Promise<void> // real model: delete the downloaded weights ("Remove downloaded model")
}
```

`load` and `generate` reject with an `AbortError` `DOMException` when their signal aborts (Cancel, Stop, Start over). A model whose `status()` is `idle` with `cached: true` is loaded when the panel opens, without the consent screen.

One turn: `buildRequest` (from the filters **as they are now**, so changes made by hand in the sidebar between turns are part of the context) → `model.generate` → `resolveAnswer`: `validateIntent` + `applyOps` on the filters at the time the answer arrives (read from a ref, so clicks made while the model was thinking are kept) → `applyFilterState`, one `setFieldFilter` per changed field (React batches them; the URL, chips, counters and plots update as for a manual change). The turn stores `{ question, output, opsApplied, notUnderstood, confirmation, stateBefore, stateAfter }`. The confirmation is `describeOps(opsApplied)`, never the model's `reply`; validation errors are shown, in words from `explainErrors`, as "Not understood: …". Undo of a turn applies its `stateBefore` and drops it and the later turns; Start over aborts a pending answer, applies `{}` and empties the conversation. Confirmations go to a polite live region inside the panel.

Model kinds (`?askModel=` in the page URL, honoured in every build because e2e runs against the production build): `fake` (rule-based: vocabulary names and aliases through `resolveValue`, age words, "older than N", "only/also/remove/except", "start over", and capitalised unknown words after "from"/"in" passed on as countries so the "not understood" path is exercised), `fake-unsupported`, `fake-error` (download fails half-way), and `default`. Without the parameter the toggle is shown only when `ASK_DEFAULT_MODEL_AVAILABLE` in `entry.ts` is `true`.

Model kinds (continued): `default` is the real model (#115, below). `ASK_DEFAULT_MODEL_AVAILABLE` in `entry.ts` is `true`, so the toggle is always shown; `?askModel=fake…` still picks a fake in every build. `eval/fromAskModel.ts` (`toEvalModel(model, vocab)`) runs any `AskModel` through `runEval` with the panel's own `buildRequest`.

### Ask: LLM worker

The real model (issues #115, #118; ADR 0012) is WebLLM (`@mlc-ai/web-llm`, pinned to 0.2.89) running `CreateMLCEngine` inside **our own** Web Worker. Only the worker imports WebLLM, so its ~2.2 MB gzip ships once, in a lazy chunk that is created only by `load` (after consent, or when the model is already cached). Files in `site/src/features/ask/llm/`:

| File | Chunk | Role |
| --- | --- | --- |
| `config.ts` | webllmModel | `ASK_MODEL_ID` (the one place to change the model), `ASK_MODELS` (id, Hugging Face URL, download size, VRAM estimate), `ASK_MAX_TOKENS` (200), `ASK_MIN_DEVICE_MEMORY_GB` (4) |
| `support.ts` | webllmModel | `checkAskSupport()`: `navigator.gpu`, `requestAdapter()` not null, `shader-f16`, and `navigator.deviceMemory` ≥ 4 where the browser reports it. `isModelCached(info)`: the model's `tensor-cache.json` is in Cache Storage `webllm/model` (checked without WebLLM). `explainLoadError()`: out of GPU memory, lost device, network, in words |
| `webllmModel.ts` | `webllmModel-*.js` (lazy, ~3 kB) | `createWebLlmModel({ vocab })`: the `AskModel` for the `default` kind. Status `unsupported` (with the reason and browsers that work) / `idle` (`sizeBytes`, `cached`) / `downloading` / `ready` / `error`. Creates the worker on `load`, sends a hidden warm-up request, calls `navigator.storage.persist()` after the load, and has `remove()` ("Remove downloaded model") |
| `prompt.ts` | webllmModel | `buildMessages(request)`: system prompt (instructions, examples unlike the eval questions, `hints` without named values), the last turns as `Question: …` / raw-output pairs (unanswered turns left out), and a last message `Current filters: …` + `request.named` + `Question: …` |
| `protocol.ts` | – | message types |
| `host.ts` | llm worker | the worker's logic, testable without WebLLM: one request at a time (a queue), `cancel` → `interruptGenerate()`, `<think>…</think>` stripped, `finish_reason === 'length'` is a failure |
| `llm.worker.ts` | `llm.worker-*.js` (lazy, budget `llmWorker`) | wires `host.ts` to `CreateMLCEngine` and `deleteModelAllInfoInCache` |

Worker protocol (ids pair requests with replies):

```ts
type ToWorker =
  | { type: 'load'; id; modelId; warmup?: { messages; schema } } // download or load from cache, then a hidden warm-up
  | { type: 'ask'; id; messages; schema }                       // schema: a stable JSON string (its grammar is cached)
  | { type: 'cancel'; id }                                      // queued: skipped; running: interruptGenerate()
  | { type: 'delete'; id; modelId }                             // deleteModelAllInfoInCache
type FromWorker =
  | { type: 'progress'; id; progress; text }  // 0–1; the panel shows bytes = progress × size
  | { type: 'loaded' | 'deleted'; id } | { type: 'answer'; id; text }
  | { type: 'error'; id; message; name? }     // name 'AbortError' for a cancelled answer
```

Each answer is `chat.completions.create({ messages, temperature: 0, max_tokens: 200, response_format: { type: 'json_object', schema }, extra_body: { enable_thinking: false } })`. The panel validates every answer with `validateIntent` before it touches the filters. Cancelling a download terminates the worker (WebLLM cannot stop a fetch; files fetched so far stay cached); a failed load also terminates it, and **Try again** starts a new one.

Fallback (#118): where `checkAskSupport` fails, the panel shows "Ask is not available in this browser" with the reason and the browsers that work, **Check again** and **Use the filters instead**; nothing is downloaded. A failed load (network, out of memory, lost device) shows the error in words with **Try again** and **Use the filters instead**. There is no CPU fallback (ADR 0012). The rest of the dashboard never waits for Ask.

**Hosts.** On load the browser fetches the model from `huggingface.co` (redirected to its CDN, `*.hf.co`) and the model library `.wasm` from `raw.githubusercontent.com` (`mlc-ai/binary-mlc-llm-libs`, `v0_2_87`). A future Content Security Policy must allow these in `connect-src`. Questions, filters and data never leave the browser.

**Real-model eval** (local only; CI has no GPU): `node site/src/features/ask/eval/real/run.mjs [modelId] [--only=<regex>] [--headed]` serves the site with Vite on `127.0.0.1:4995`, opens installed Google Chrome (headless WebGPU works on macOS) with a profile in `$ASK_EVAL_OUT` (default `$TMPDIR/gutmap-ask-eval`, outside the repo; the first run downloads the model there), and runs `eval/real/browserEval.ts` in the page: the app's worker, prompt and validator through `toEvalModel` + `runEval`. It prints the report and saves JSON with full, tuning and held-out scores. `eval/holdout.ts` holds out every fifth question and conversation (`s005`, `s010`, …, `m05`, …), about 20% of the set, never used to write prompt examples or rules.

## Known limits

- hyparquet decodes only SNAPPY and uncompressed Parquet out of the box. The contract says zstd, so either the pipeline writes snappy or the site adds `hyparquet-compressors` and passes it as `compressors` to `createParquetLoader`.
- Categoricals are limited to 65,535 distinct values (`Uint16Array` codes).
