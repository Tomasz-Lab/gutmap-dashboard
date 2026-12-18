# Research: how to build and host the gutMAP dashboard

Date: 2026-12-18. Outcome recorded in ADRs 0002–0006.

## Requirements that drive the choice
- Free hosting, not tied to a paid plan.
- Interactive and modern: instant cross-filtering, map, plots, table.
- Responsive under load; ~10 users now, ready for wide public use later.
- Incremental delivery (v0.1 first), CI/CD with tests and validation, versioned releases.
- Team knows Python; another stack is fine if it serves the product better.

## The data
97,279 rows × 36 columns, 21 MB CSV (real data, kept outside the repo). As Parquet with dictionary encoding it is ~2–3 MB. Many fields are sparse (age 38%, BMI 18%, antibiotics 22%, sex 53%). This volume fits comfortably in a browser: scanning 100k rows × 10 filters on typed arrays takes a few milliseconds.

**Conclusion:** no database or API server is needed. All filtering can run in the client.

## Option 1 — Hosting model

| Option | Cost | Load behaviour | Verdict |
| --- | --- | --- | --- |
| Python server (Dash / Streamlit / Shiny) on free tier (HF Spaces, Streamlit Community Cloud, Render free) | free, with limits | single small container, sleeps when idle (cold starts of 30 s+), RAM limits, each user costs server CPU | rejected: laggy and fragile under load |
| Python server on own VM / university server | free-ish | needs ops, scaling by hand | rejected for v0.1 |
| **Static site + client-side compute (GitHub Pages)** | free for public repos | files served from a CDN; every user computes locally, so 10 and 10,000 users cost the same | **chosen** |
| Static on Cloudflare Pages / Netlify | free tier | similar; Cloudflare adds free PR previews | kept as fallback (ADR 0002) |

The repo is public and already on GitHub, so GitHub Pages + GitHub Actions + GitHub Releases keeps everything on one provider with no extra accounts.

## Option 2 — Language / framework

| Option | Pros | Cons |
| --- | --- | --- |
| Streamlit / Dash (server) | Python, fast to prototype | needs a server (see above); every interaction is a round trip; limited UI polish |
| Python in the browser (Pyodide: stlite, marimo, Shinylive) | Python, static hosting | 10–20 MB runtime download, slow first load, weaker UI components |
| **TypeScript + React + Vite** | modern UX, huge ecosystem, fast, typed, best tooling for tests (Vitest, Playwright) | second language next to Python |
| TypeScript + Svelte | smaller bundles | smaller ecosystem |

**Chosen:** Python stays where it is strongest (data cleaning, validation, controlled vocabularies) in a build-time pipeline; the UI is TypeScript + React + Vite.

## Option 3 — In-browser data engine

| Option | Size | Notes |
| --- | --- | --- |
| DuckDB-WASM | ~6–10 MB wasm | full SQL; overkill and slow to start for 100k rows |
| Mosaic (vgplot + DuckDB) | as above | excellent for millions of rows; growth path |
| Apache Arrow JS + IPC file | ~200 KB lib | good, but Arrow files are larger than Parquet |
| **hyparquet + own filter engine on typed arrays in a Web Worker** | ~10 KB lib | tiny, fast; we control unknown handling and per-option counts exactly as the spec wants |

Growth path: if data grows to millions of rows, switch the worker engine to DuckDB-WASM / Mosaic behind the same interface (new ADR).

## Option 4 — Charts and map

| Option | Notes |
| --- | --- |
| Plotly.js | familiar from Python, but ~3.5 MB and slower re-renders |
| MapLibre / deck.gl + separate chart lib | best for tiled maps; heavier than needed for a country choropleth |
| Vega-Lite | declarative, good, slower for frequent updates |
| **Apache ECharts** | one library for choropleth (GeoJSON, zoom/pan, click, labels, visualMap log scale) and all bar/histogram plots; canvas rendering, tree-shakeable, brush support for later "plots as filters" |

Map geometry: Natural Earth 110m countries (public domain), joined on ISO3 codes produced by the pipeline.

## Option 5 — Quality and delivery
- Python: ruff (lint+format), mypy, pytest, pandera schema checks on the output table.
- Frontend: ESLint, Prettier, `tsc --noEmit`, Vitest (filter engine), Playwright (end-to-end smoke in a real browser), bundle-size budget.
- GitHub Actions on every PR; branch protection on `main`.
- Versioning: SemVer driven by Conventional Commits via release-please; a `v*` tag deploys to GitHub Pages; rollback = redeploy an older tag.
