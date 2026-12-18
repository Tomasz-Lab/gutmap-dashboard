# 0004. Data format and in-browser filtering: Parquet + Web Worker filter engine

- Status: accepted
- Date: 2026-12-18

## Context

The browser must filter ~100k rows on ~10 fields, compute per-option counts "under the other active filters" for every filter, and update map, plots and table on every change without blocking the UI.

## Options considered

1. DuckDB-WASM / Mosaic — full SQL, but 6–10 MB of wasm and slower startup; overkill for 100k rows.
2. Apache Arrow IPC + arrow-js — fine, larger files than Parquet.
3. Parquet read with **hyparquet** (~10 KB, pure JS) + a purpose-built engine on typed arrays.

## Decision

- The pipeline writes one `samples.parquet` (dictionary-encoded categoricals, numeric columns as float32/int, nulls for unknown numerics) plus small JSON lookups (country ISO3 → name/continent, health vocabulary, column metadata).
- A **Web Worker** loads the Parquet with hyparquet and converts columns to typed arrays: categoricals as `Uint16Array` codes with an explicit `unknown` code, numerics as `Float32Array` with `NaN` for unknown.
- The engine evaluates filters as AND across fields and OR within a field. Per-field "facet" counts are computed by applying all filters except the field's own (the map also ignores the country filter). Results (counts, histograms, selected row indices) are posted back to the UI.
- The engine has a narrow interface (`setFilters → results`) so it can later be swapped for DuckDB-WASM without touching UI code.

## Consequences

- Target: under 20 ms per filter update on a laptop; covered by a Vitest benchmark/regression test.
- The engine is the most critical code and needs thorough unit tests (unknown handling, ranges, OR/AND, facet counts).
