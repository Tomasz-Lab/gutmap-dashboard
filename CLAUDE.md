# CLAUDE.md — gutMAP dashboard

Static web dashboard to browse and filter the metadata of ~97k uniformly processed human gut metagenomes (gutMAP) and export a sample selection. Researchers filter on the left, watch a world map and plots update, then export sample IDs / metadata (later: a download command for gutMAP outputs on S3).

## Read first
- `docs/spec.md` — product spec, source of truth for the UI and behaviour.
- `docs/roadmap.md` — phase-by-phase plan and current status. Work only on the current phase.
- `docs/adr/` — architecture decisions. Follow them; to change one, write a new ADR that supersedes it.
- `docs/development.md` — setup, commands, branching and release how-to.
- `docs/research.md` — why the stack was chosen.
- `docs/data/output-schema.md` — the data contract between pipeline and site.
- `docs/architecture.md` — filter engine, worker protocol and data flow in the site.
- `docs/data/dictionary.md`, `docs/data/health-vocabulary.md` — normalisation rules and vocabularies (ADR 0009).

## Architecture (ADR 0002–0005)
- **Fully static, client-side app on GitHub Pages. No backend, no paid services.**
- `pipeline/` — Python 3.12 + uv, polars, pandera, pytest. Reads the metadata CSV (`data/synthetic/metadata_synthetic.csv` for now), normalises, validates, writes `samples.parquet` + small JSON lookups into `site/public/data/` (generated, git-ignored).
- `site/` — TypeScript + React + Vite (pnpm, Node 24 LTS, oxlint, Prettier; ADR 0007). Parquet is read with hyparquet inside a Web Worker; filtering runs on dictionary-encoded typed arrays in that worker. Charts and the world map use Apache ECharts. The landing page (`features/landing/`) is at the site root, the dashboard at `?view=explore` (ADR 0010); the landing's sample atlas is described in ADR 0011. The dashboard look (tokens, dark/paper themes, figure style, export modal) follows ADR 0014. Ask mode (`features/ask/`) runs an open LLM in the browser via WebLLM in its own worker to set filters (ADR 0012); real model weights come from the Hugging Face CDN, never from the repo.
- `docs/` — spec, roadmap, ADRs, data reports.
- **Data storage (ADR 0008):** real data (metadata and gutMAP outputs) live in AWS S3, never in git. Code talks to S3 only through config (`AWS_ENDPOINT_URL`, bucket, `VITE_DATA_URL`). Locally and in CI, S3 is emulated with `moto` server on `localhost:4566` (no Docker, no AWS account).

## Data rules
- One row per run (`run_accession` is the unique key). The pipeline must never drop rows; a test checks row count in == out.
- Empty / missing values become an explicit `unknown` (categoricals) or null with an "include unknown" option (numerics). Filters, plots and counters always show unknown — never hide it silently.
- Age is normalised to years (raw value and unit are kept). Health status keeps the raw value plus a controlled-vocabulary group.
- **Only synthetic data in the repo for now.** `data/synthetic/metadata_synthetic.csv` (5,000 fake rows, same 36 columns as the real gutMAP metadata, fake accessions `SRRSYN…`/`PRJSYN…`) is used for development, tests, CI and deploys. The real metadata are not public: never commit or upload them or anything derived from them (`data/raw/` stays git-ignored as a safety net) until the project owner says so.
- Input CSVs are never edited by hand. Changes to normalisation rules go into code + tests + `docs/data/`.

## Workflow (ADR 0006) — mandatory
1. Every change belongs to a GitHub issue (`Tomasz-Lab/gutmap-dashboard`). Pick issues from the current phase milestone.
2. Branch from up-to-date `main`: `<type>/<issue-number>-<short-name>` (e.g. `feat/12-age-filter`). Never commit to `main` directly.
3. Conventional Commits (`feat:`, `fix:`, `docs:`, `chore:`, `ci:`, `test:`, `refactor:`, `perf:`), small commits, push often.
4. Open a PR with `Closes #N`; merge (squash) only when CI is green.
5. Releases: release-please opens a release PR from commit history; merging it tags `vX.Y.Z` and the tag deploys to GitHub Pages. Merges to `main` alone do not deploy.

## Parallel work with subagents
When several agents work at once (each in its own git worktree), shared files are edited only by the orchestrating session: `docs/roadmap.md`, `CLAUDE.md`, `docs/development.md`, `docs/data/dictionary.md`, `pipeline/src/pipeline/__main__.py`, `site/src/App.tsx` (unless it is the agent's issue), `pyproject.toml`, `uv.lock`, `site/package.json`, `site/pnpm-lock.yaml`. Agents put proposed doc changes in their PR description and never merge. Merges happen one at a time (`main` requires up-to-date branches).

## Definition of done (per issue)
- Acceptance criteria in the issue are met, with tests (pytest / Vitest / Playwright as relevant).
- Lint, type-check, tests and build pass locally and in CI.
- Docs updated: `docs/roadmap.md` status, `docs/development.md` for new commands, a new ADR for any architectural decision, `docs/data/` for data-rule changes. Keep this file current when commands or layout change.

## Commands
See `docs/development.md` for details.
- Python (repo root): `uv sync`, `uv run pytest` (`--cov` for coverage), `uv run ruff check`, `uv run ruff format --check`, `uv run mypy`, `uv run python -m pipeline build` (data → `site/public/data`, needed before dev/e2e), `uv run python -m pipeline report`, `uv run python -m pipeline s3-local [--publish]` (local S3 on :4566), `uv run python -m pipeline publish`
- Frontend: `pnpm -C site dev | build | lint | format:check | typecheck | test | coverage | e2e` (Node 24 at `/opt/homebrew/opt/node@24/bin`, keg-only); e2e against local S3: `pnpm -C site exec playwright test -c playwright.s3.config.ts`

## Conventions
- English for code, docs, issues, commits and PRs.
- Performance matters: keep heavy work in the worker, keep the main bundle small, measure before optimising.
- Credit original studies: keep study / BioProject / PMID visible wherever samples are listed.
