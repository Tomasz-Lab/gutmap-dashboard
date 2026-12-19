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
- Node.js 24 LTS + pnpm via corepack: `brew install node@24`, add `/opt/homebrew/opt/node@24/bin` to `PATH`, then `corepack enable` (pnpm version is pinned in `site/package.json`)
- GitHub CLI `gh`

## Data
Development, tests, CI and deploys use `data/synthetic/metadata_synthetic.csv`: 5,000 fake samples with the same 36 columns as the real gutMAP metadata and realistic sparsity and edge cases (mixed age units, empty values, label variants). The real metadata are not in the repo and must not be uploaded until the project owner approves; `data/raw/` stays git-ignored for when they return.

## Python pipeline setup
```bash
uv sync                       # creates .venv with runtime + dev dependencies from uv.lock
uv run python -m pipeline -h  # CLI
```
`pyproject.toml` lives at the repo root; the package is in `pipeline/src/pipeline`, tests in `pipeline/tests`. Ruff (lint + format) and mypy (strict) are configured there.

## Frontend setup
```bash
cd site
pnpm install
pnpm exec playwright install chromium   # once, for e2e tests
pnpm dev                                # http://localhost:5173/gutmap-dashboard/
```
Vite + React + TypeScript (strict). Lint: oxlint; format: Prettier; unit tests: Vitest + Testing Library (`src/**/*.test.tsx`); e2e: Playwright (`e2e/`, runs against the production build via `vite preview`). The app version shown in the footer comes from `package.json` or the `APP_VERSION` env var at build time; the base path comes from `VITE_BASE` (default `/gutmap-dashboard/`).

## Data for local development
The site loads its data at runtime from `site/public/data/` (git-ignored): `samples.parquet` (snappy), `countries.json`, `health.json`, `columns.json`, `manifest.json`. Build it before `pnpm -C site dev`, `build` or `e2e`:
```bash
uv run python -m pipeline build
pnpm -C site dev
```
Without it the page shows "The data could not be loaded" with a Retry button. CI and the deploy workflow run the same build on the synthetic CSV.

### Loading data from S3 (`VITE_DATA_URL`)
`VITE_DATA_URL` is read at build time. Unset, the site uses the bundled data under `<base>data/`. Set it to a bucket prefix to read `current.json` there and the versioned files under `<prefix><data_version>/` (without `current.json` it reads `<prefix>manifest.json`). The server must send CORS headers for the site's origin. The local S3 emulator (ADR 0008) arrives with #57.

## Commands

| Task | Command |
| --- | --- |
| Python tests / lint / format / types | `uv run pytest` · `uv run ruff check` · `uv run ruff format --check` · `uv run mypy` |
| Build data | `uv run python -m pipeline build` (synthetic CSV → `site/public/data`); options `--input PATH --out DIR --data-version V --source synthetic\|real` |
| Data report | `uv run python -m pipeline report [--input PATH] [--out FILE]` → `data/processed/report.md` (git-ignored) |
| Dev server | `pnpm -C site dev` |
| Frontend checks | `pnpm -C site lint` · `format:check` · `typecheck` · `test` · `e2e` · `build` |

## Git hooks
```bash
uv run pre-commit install   # once per clone
```
Hooks: large-file and merge-conflict checks, YAML/JSON checks, end-of-file and whitespace fixes, ruff (lint + format), Prettier for `site/`, and a hard block on anything under `data/raw/` (real metadata).

## Continuous integration
`.github/workflows/ci.yml` runs on every PR and push to `main`:
- **pipeline** job: `uv sync --locked`, ruff check, ruff format check, mypy, pytest
- **site** job: `pnpm install --frozen-lockfile`, oxlint, Prettier check, tsc, Vitest, build, Playwright e2e (report uploaded on failure)

Both jobs are required checks on `main`. `pr-title.yml` checks that PR titles follow Conventional Commits (the squash commit uses the PR title, and release-please reads it). Run the same commands locally before pushing.

## Workflow (ADR 0006)
1. Take an issue from the current phase milestone and assign yourself.
2. `git switch main && git pull && git switch -c feat/<issue>-<short-name>`
3. Commit in Conventional Commits style; push early.
4. `gh pr create --fill` with `Closes #<issue>` in the body; CI must be green; squash-merge.
5. Update docs in the same PR (roadmap status, this file, ADRs, `CLAUDE.md`).

## Releases and deploy (ADR 0006)
- `.github/workflows/release-please.yml` runs on every push to `main`. release-please keeps a "chore(main): release x.y.z" PR open with the next version and `CHANGELOG.md`, computed from Conventional Commits since the last release.
- One version for the whole repo: `version.txt` + `.release-please-manifest.json`, mirrored into `site/package.json` and `pipeline/src/pipeline/__init__.py` (`x-release-please-version` marker). Never bump versions by hand.
- Pre-0.1: `feat`/`fix` both bump the patch (0.0.x). v0.1.0 is forced with a commit footer `Release-As: 0.1.0`.
- PRs opened by GitHub Actions don't trigger CI by themselves, so the release workflow dispatches `ci.yml` on the release branch to give it the required checks.
- When you are ready to ship, merge the release PR: release-please tags `vX.Y.Z` and creates the GitHub Release.
- In the same Release workflow run, the new tag is built and deployed to GitHub Pages by the reusable `.github/workflows/deploy.yml` (tags created with `GITHUB_TOKEN` cannot trigger a separate workflow). Live site: https://tomasz-lab.github.io/gutmap-dashboard/
- Deploy builds always check out a release tag; the footer shows that tag. Merges to `main` never deploy.
- Rollback: `gh workflow run deploy.yml -f tag=v0.0.1` (or Actions → Deploy → Run workflow) with an earlier tag.
- The `github-pages` environment only accepts deployments from `main` (the Release workflow) and `v*` tags.
- Until real data are approved for publication, deploys contain the synthetic dataset only.
