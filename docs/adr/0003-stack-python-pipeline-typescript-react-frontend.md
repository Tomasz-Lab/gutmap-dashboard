# 0003. Stack: Python data pipeline, TypeScript + React + Vite frontend

- Status: accepted
- Date: 2026-12-18

## Context

The team knows Python. The UI must be modern, fast and well tested, and must run without a server (ADR 0002).

## Options considered

1. All Python with a server (Dash/Streamlit) — conflicts with ADR 0002.
2. Python in the browser (Pyodide: stlite/marimo/Shinylive) — 10–20 MB runtime, slow first load, limited UI.
3. Python for data at build time + TypeScript web frontend.

## Decision

- **`pipeline/`**: Python 3.12, managed with **uv**; **polars** for transforms, **pandera** for schema validation, **pytest**, **ruff** (lint + format), **mypy**. Run with `uv run python -m pipeline build`.
- **`site/`**: **TypeScript** (strict), **React**, **Vite**, package manager **pnpm**, **Node 22 LTS**. Tests with **Vitest** (unit) and **Playwright** (end-to-end). **ESLint** + **Prettier**.
- State management kept minimal (React state + a small store such as Zustand if needed); filter state is mirrored in the URL.

## Consequences

- Two toolchains in one repo; CI runs both.
- Data cleaning stays in Python where the team is strongest; the browser only reads clean, typed columns.
