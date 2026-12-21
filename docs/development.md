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
The site loads its data at runtime from `site/public/data/` (git-ignored): `samples.parquet` (snappy), `countries.json`, `health.json`, `columns.json`, `summary.json` (landing headline numbers), `landing.json` (landing atlas: studies and a capped sample set), `manifest.json`. Build it before `pnpm -C site dev`, `build` or `e2e`:
```bash
uv run python -m pipeline build
pnpm -C site dev
```
The dev server opens the landing page; the dashboard is at `http://localhost:5173/gutmap-dashboard/?view=explore` (ADR 0010). Without the data the page shows "The data could not be loaded" with a Retry button. CI and the deploy workflow run the same build on the synthetic CSV.

### Loading data from S3 (`VITE_DATA_URL`)
`VITE_DATA_URL` is read at build time. Unset, the site uses the bundled data under `<base>data/`. Set it to a bucket prefix to read `current.json` there and the versioned files under `<prefix><data_version>/` (without `current.json` it reads `<prefix>manifest.json`). The server must send CORS headers for the site's origin. See the local emulator below.

### Local S3 emulator (moto)
Real data live in S3 (ADR 0008). Locally and in CI, S3 is emulated by moto: no Docker, no AWS account, data kept in memory.
```bash
uv run python -m pipeline s3-local            # http://localhost:4566, bucket gutmap-dev; Ctrl-C to stop
uv run python -m pipeline s3-local --publish  # also build + publish the dashboard data
VITE_DATA_URL=http://localhost:4566/gutmap-dev/dashboard/ pnpm -C site dev
```
`s3-local` creates the bucket with CORS (GET/HEAD from `localhost:5173`, `localhost:4173` and `*`, emulator only), public read on `dashboard/*`, and uploads the synthetic CSV to `metadata/source/synthetic/metadata.csv`. Options: `--port`, `--bucket` (default `$GUTMAP_BUCKET` or `gutmap-dev`).

Other tools talk to it through the standard AWS env (no config files, no real credentials):
```bash
export AWS_ENDPOINT_URL=http://localhost:4566 GUTMAP_BUCKET=gutmap-dev
export AWS_ACCESS_KEY_ID=test AWS_SECRET_ACCESS_KEY=test AWS_DEFAULT_REGION=us-east-1
```
In pytest use the `s3_client` (in-process `mock_aws`) or `moto_endpoint` (HTTP server on a free port) fixtures from `pipeline/tests/conftest.py`. E2E against the emulator: `pnpm -C site exec playwright test -c playwright.s3.config.ts` (starts the emulator and its own build on port 4174; also runs in CI).

### Reading from and publishing to S3
`build` and `report` accept `--input s3://bucket/key`. `publish` uploads a built data folder:
- files go to `s3://<bucket>/<prefix><data_version>/` with `Cache-Control: public, max-age=31536000, immutable`;
- `<prefix>current.json` is written last, with `no-cache`.

Defaults: bucket `$GUTMAP_BUCKET`, prefix `dashboard/`, version from `manifest.json`. Versions are immutable (`--overwrite` to force) and must match `[A-Za-z0-9._-]+`. Endpoint and credentials come only from the standard AWS env (`AWS_ENDPOINT_URL`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_DEFAULT_REGION`). The emulator's bucket policy is local-only: a real bucket gets its own public-read policy and CORS for the Pages origin when going live (#60).

## Commands

| Task | Command |
| --- | --- |
| Python tests / lint / format / types | `uv run pytest` · `uv run ruff check` · `uv run ruff format --check` · `uv run mypy` |
| Python coverage | `uv run pytest --cov` (branch coverage of `pipeline/src/pipeline`, gate `fail_under` in `pyproject.toml`); add `--cov-report=html` for `coverage/pipeline/html/index.html` |
| Build data | `uv run python -m pipeline build` (synthetic CSV → `site/public/data`); options `--input PATH|s3://bucket/key --out DIR --data-version V --source synthetic\|real` |
| Data report | `uv run python -m pipeline report [--input PATH] [--out FILE]` → `data/processed/report.md` (git-ignored) |
| Local S3 | `uv run python -m pipeline s3-local [--port 4566] [--bucket gutmap-dev] [--publish]` |
| Publish data | `uv run python -m pipeline publish --data-dir site/public/data [--bucket B] [--prefix dashboard/] [--data-version V] [--overwrite]` |
| Dev server | `pnpm -C site dev` |
| Frontend checks | `pnpm -C site lint` · `format:check` · `typecheck` · `test` · `e2e` · `build` |
| Frontend coverage | `pnpm -C site coverage` (Vitest + v8; thresholds in `site/vite.config.ts`; HTML report in `site/coverage/index.html`) |
| Accessibility check | `e2e/axe.spec.ts` runs axe-core (`@axe-core/playwright`, WCAG 2.2 A/AA) on the landing, both dashboard themes, the Download modal and the Ask panel as part of `pnpm -C site e2e`; exclude a rule only for one element, with the reason in a comment |
| Ask without a real model | open `?view=explore&askModel=fake` (also `fake-unsupported`, `fake-error`); rule-based fake in `site/src/features/ask/fakeModel.ts`, used by `e2e/ask.spec.ts` |
| Real-model Ask eval (local, WebGPU) | `node site/src/features/ask/eval/real/run.mjs [modelId] [--only=<regex>] [--headed]`; serves on `127.0.0.1:4995`, Chrome profile in `$ASK_EVAL_OUT` (outside the repo; downloads 1–2.3 GB once; delete the profile afterwards). Reports full, tuning and held-out scores. Never runs in CI. |
| E2E against local S3 | `pnpm -C site exec playwright test -c playwright.s3.config.ts` |

## Git hooks
```bash
uv run pre-commit install   # once per clone
```
Hooks: large-file and merge-conflict checks, YAML/JSON checks, end-of-file and whitespace fixes, ruff (lint + format), Prettier for `site/`, and a hard block on anything under `data/raw/` (real metadata).

## Continuous integration
`.github/workflows/ci.yml` runs on every PR and push to `main`:
- **pipeline** job: `uv sync --locked`, ruff check, ruff format check, mypy, pytest with coverage
- **site** job: `pnpm install --frozen-lockfile`, oxlint, Prettier check, tsc, Vitest with coverage, build, bundle-size budget, Playwright e2e and the e2e against the local S3 emulator (report uploaded on failure)

**Bundle-size budget.** After `pnpm -C site build`, run `node site/scripts/check-bundle-size.mjs` (CI runs it in the `site` job). It prints the gzip size of the initial JS, the worker, the lazy ECharts chunk, other lazy chunks and CSS, and fails when one is over its budget. Budgets are constants at the top of the script (measured size + ~15%); raise one only on purpose and say why in the PR.

**Coverage.** Both test runs measure coverage and fail below their gate: the pipeline's `fail_under` (`[tool.coverage.report]` in `pyproject.toml`, lines + branches of `pipeline/src/pipeline`) and the site's `test.coverage.thresholds` (`site/vite.config.ts`: statements, branches, functions, lines; tests, `src/test/`, `*.d.ts` and the real-model eval scripts are excluded). Gates sit a few points below the measured values; raise them as coverage grows, lower one only on purpose and say why in the PR. Each job writes a coverage table to the run's summary page and uploads the HTML report as an artifact (`coverage-pipeline`, `coverage-site`; kept 7 days).

Both jobs are required checks on `main`. `pr-title.yml` checks that PR titles follow Conventional Commits (the squash commit uses the PR title, and release-please reads it). Run the same commands locally before pushing.

**Release PR checks.** The release workflow dispatches CI on the release-please branch. If GitHub marks the release PR's own `pull_request` runs as *action required* and the merge stays blocked, approve the latest run (`gh api -X POST repos/Tomasz-Lab/gutmap-dashboard/actions/runs/<id>/approve`) or re-run the dispatched CI, then merge.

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
- **Coverage badges.** After the build, the deploy runs both coverage suites and `node site/scripts/coverage-badges.mjs --out site/dist/badges`, which writes [shields.io endpoint](https://shields.io/badges/endpoint-badge) files `badges/coverage-pipeline.json` and `badges/coverage-site.json` (site: line coverage) into the Pages site. The README badges read them through `https://img.shields.io/endpoint?url=https://tomasz-lab.github.io/gutmap-dashboard/badges/coverage-<suite>.json`, so no third-party coverage service is needed. These steps are best effort (`continue-on-error`): a failed or missing run gives an `unknown` badge, never a failed deploy. Badges update only on a release deploy. Redeploying a tag older than v0.4.4 (rollback) publishes no badge files, so the badges show an error until the next release.
- Rollback: `gh workflow run deploy.yml -f tag=v0.0.1` (or Actions → Deploy → Run workflow) with an earlier tag.
- The `github-pages` environment only accepts deployments from `main` (the Release workflow) and `v*` tags.
- Until real data are approved for publication, deploys contain the synthetic dataset only.
