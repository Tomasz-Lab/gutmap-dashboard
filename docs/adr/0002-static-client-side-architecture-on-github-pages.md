# 0002. Fully static, client-side architecture hosted on GitHub Pages

- Status: accepted
- Date: 2026-12-18

## Context

Hosting must be free and not depend on any paid plan. The dashboard must feel instant, stay responsive under load (about 10 users now, possibly many more later) and need no operations work. The dataset is ~97k rows (~2–3 MB as Parquet), small enough to filter entirely in the browser. See `docs/research.md`.

## Options considered

1. Python server (Dash/Streamlit) on a free tier — cold starts, RAM limits, cost per user, poor under load.
2. Own server / VM — needs maintenance and manual scaling.
3. Static site on a CDN with all compute in the browser — free, scales with users automatically.

## Decision

Build a fully static single-page app. A build-time pipeline produces the data files; the browser downloads them once and does all filtering and aggregation locally. Host on **GitHub Pages** (free for public repos), deployed by GitHub Actions. No backend and no database in v0.x.

## Consequences

- Zero hosting cost; load does not grow with users; served from a CDN with long-lived caching of content-hashed assets.
- Initial load includes the data file, so its size must stay within a budget (target < 5 MB compressed).
- Anything published on Pages is public. Real data may only be deployed after the owner approves publication; until then deploys use the synthetic dataset in `data/synthetic/`.
- Fallback: Cloudflare Pages (free, adds PR previews) can host the same build without code changes.
- Growth path: if data grows to millions of rows, revisit with DuckDB-WASM/Mosaic or pre-aggregated tiles (new ADR).
