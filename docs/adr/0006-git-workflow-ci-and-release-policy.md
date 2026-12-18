# 0006. Git workflow, CI, versioning and release/deploy policy

- Status: accepted
- Date: 2026-12-18

## Context

The app is versioned and deployed publicly and must stay validated and tested. Work is done in small steps tracked as GitHub issues.

## Decision

**Branching**
- `main` is protected: changes only via pull request, CI must pass, linear history (squash merge).
- One branch per issue: `<type>/<issue>-<short-name>`, e.g. `feat/14-age-filter`.
- PR description contains `Closes #N`.

**Commits**: Conventional Commits (`feat`, `fix`, `docs`, `chore`, `ci`, `test`, `refactor`, `perf`; `!` or `BREAKING CHANGE:` for breaking changes). The squash-merge title must follow the same format.

**CI (GitHub Actions, on every PR and push to `main`)**
- Pipeline: `ruff check`, `ruff format --check`, `mypy`, `pytest` (on the synthetic dataset, incl. pandera schema checks).
- Site: oxlint (ADR 0007), Prettier check, `tsc --noEmit`, Vitest, `vite build`, Playwright smoke test against the built site, bundle-size budget.

**Versioning and releases**
- SemVer. Before v0.1.0, phase releases are `0.0.x` (release-please `bump-patch-for-minor-pre-major`); v0.1.0 is cut deliberately at the end of Phase 6 with a `Release-As: 0.1.0` commit footer. After that, `feat` bumps the minor version and `fix` the patch until 1.0.0.
- **release-please** keeps a release PR open with the next version and `CHANGELOG.md`. Merging it creates tag `vX.Y.Z` and a GitHub Release.

**Deploy**
- Only a `v*` tag deploys to production (GitHub Pages) through the `deploy` workflow. Merges to `main` do not deploy.
- Rollback: run the `deploy` workflow manually (`workflow_dispatch`) with an earlier tag.
- Until the owner approves publishing the real data, deploys bundle the synthetic dataset.

## Consequences

- Every user-visible change appears in the changelog automatically.
- Production always matches a tagged, tested commit.
- No preview deploys per PR in v0.x (GitHub Pages has one site); can be added with Cloudflare Pages later.
