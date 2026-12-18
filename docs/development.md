# Development guide

This guide grows with each phase. Commands marked *(Phase N)* don't exist yet.

## Repository layout

```
CLAUDE.md            context and rules for AI coding sessions
data/synthetic/      fake metadata (5,000 rows, real schema) used everywhere for now
docs/                spec, roadmap, research, ADRs, data docs
pipeline/            Python data pipeline (Phase 0/1)
site/                TypeScript + React + Vite web app (Phase 0+)
.github/workflows/   CI, release-please, deploy (Phase 0)
```

## Prerequisites
- [uv](https://docs.astral.sh/uv/) (installs Python 3.12 itself; pinned in `.python-version`)
- Node.js 22 LTS + pnpm (`brew install node@22 && corepack enable`) *(Phase 0)*
- GitHub CLI `gh`

## Data
Development, tests, CI and deploys use `data/synthetic/metadata_synthetic.csv`: 5,000 fake samples with the same 36 columns as the real gutMAP metadata and realistic sparsity and edge cases (mixed age units, empty values, label variants). The real metadata are not in the repo and must not be uploaded until the project owner approves; `data/raw/` stays git-ignored for when they return.

## Python pipeline setup
```bash
uv sync                       # creates .venv with runtime + dev dependencies from uv.lock
uv run python -m pipeline -h  # CLI
```
`pyproject.toml` lives at the repo root; the package is in `pipeline/src/pipeline`, tests in `pipeline/tests`. Ruff (lint + format) and mypy (strict) are configured there.

## Commands

| Task | Command |
| --- | --- |
| Python tests / lint / format / types | `uv run pytest` · `uv run ruff check` · `uv run ruff format --check` · `uv run mypy` |
| Build data *(Phase 1)* | `uv run python -m pipeline build --input data/synthetic/metadata_synthetic.csv --out site/public/data` |
| Data report *(Phase 1)* | `uv run python -m pipeline report` |
| Dev server *(Phase 0)* | `pnpm -C site dev` |
| Frontend checks *(Phase 0)* | `pnpm -C site lint` · `typecheck` · `test` · `e2e` · `build` |

## Workflow (ADR 0006)
1. Take an issue from the current phase milestone and assign yourself.
2. `git switch main && git pull && git switch -c feat/<issue>-<short-name>`
3. Commit in Conventional Commits style; push early.
4. `gh pr create --fill` with `Closes #<issue>` in the body; CI must be green; squash-merge.
5. Update docs in the same PR (roadmap status, this file, ADRs, `CLAUDE.md`).

## Releases and deploy (ADR 0006)
- release-please keeps a "chore(main): release x.y.z" PR open. Merge it to tag and publish a release.
- The tag triggers the `deploy` workflow → GitHub Pages.
- Rollback: Actions → `deploy` → Run workflow → enter the earlier tag.
- Until real data are approved for publication, deploys contain the synthetic dataset only.
