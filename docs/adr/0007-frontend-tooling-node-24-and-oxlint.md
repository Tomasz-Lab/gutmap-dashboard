# 0007. Frontend tooling: Node 24 LTS and oxlint

- Status: accepted (amends [0003](0003-stack-python-pipeline-typescript-react-frontend.md) and [0006](0006-git-workflow-ci-and-release-policy.md) on tooling)
- Date: 2026-12-18

## Context

ADR 0003 named Node 22 and ESLint. When scaffolding the frontend (#2), Node 24 was the active LTS line (Node 22 is in maintenance until April 2027), and the current Vite React template ships with **oxlint** instead of ESLint.

## Decision

- Use **Node 24 LTS** (pinned in `.node-version` and `engines`), **pnpm** via corepack (pinned in `packageManager`).
- Use **oxlint** (with the react, typescript and oxc plugins) as the linter, run with `--deny-warnings`. Keep **Prettier** for formatting.
- TypeScript is in strict mode with `noUncheckedIndexedAccess`.

## Consequences

- Linting is much faster and needs less config; some niche ESLint plugins are not available. If a needed rule is missing, add ESLint for that rule only (new ADR).
- CI uses Node 24 and the pinned pnpm version.
