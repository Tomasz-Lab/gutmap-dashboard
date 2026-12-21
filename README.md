<div align="center">

# gutMAP dashboard

**Browse, filter and export the metadata of ~97,000 uniformly processed human gut metagenomes, entirely in your browser.**

[![CI](https://github.com/Tomasz-Lab/gutmap-dashboard/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Tomasz-Lab/gutmap-dashboard/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/Tomasz-Lab/gutmap-dashboard?sort=semver)](https://github.com/Tomasz-Lab/gutmap-dashboard/releases/latest)
[![Live demo](https://img.shields.io/badge/demo-GitHub%20Pages-0f1012?logo=github)](https://tomasz-lab.github.io/gutmap-dashboard/)
[![Pipeline coverage](https://img.shields.io/endpoint?url=https://tomasz-lab.github.io/gutmap-dashboard/badges/coverage-pipeline.json)](docs/development.md#continuous-integration)
[![Site coverage](https://img.shields.io/endpoint?url=https://tomasz-lab.github.io/gutmap-dashboard/badges/coverage-site.json)](docs/development.md#continuous-integration)
<br>
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue)](LICENSE)
[![Python 3.12](https://img.shields.io/badge/python-3.12-3776AB?logo=python&logoColor=white)](.python-version)
[![Node 24](https://img.shields.io/badge/node-24%20LTS-5FA04E?logo=nodedotjs&logoColor=white)](.node-version)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)](site/tsconfig.app.json)
[![Conventional Commits](https://img.shields.io/badge/Conventional%20Commits-1.0.0-FE5196?logo=conventionalcommits&logoColor=white)](https://www.conventionalcommits.org)

[**Live demo**](https://tomasz-lab.github.io/gutmap-dashboard/) · [User guide](docs/user-guide.md) · [Roadmap](docs/roadmap.md) · [Changelog](CHANGELOG.md)

</div>

![gutMAP landing page: headline numbers and the interactive sample atlas](docs/assets/screenshot-landing.png)

![gutMAP dashboard: filters, counters and the world map of the current selection](docs/assets/screenshot-dashboard.png)

<p align="center"><sub>Screenshots show the <b>synthetic demo dataset</b> (5,000 fake samples), not the real gutMAP collection.</sub></p>

## What it is

**gutMAP** is a collection of public human gut metagenomes, ~97,000 runs, processed with one uniform pipeline so that samples from different studies can be compared directly. This dashboard is its front door: researchers narrow the collection down by country, age, sex, BMI, health status, antibiotics, study and sequencing depth, watch the map and plots update as they go, and export the selection (sample IDs or a metadata table; a download command for the gutMAP outputs will follow).

The app is fully static: a Python pipeline turns the metadata into a compact Parquet file and JSON lookups, and a React app on GitHub Pages does all filtering in the browser. There is no backend and no paid service.

> [!NOTE]
> The public demo and this repository contain **synthetic data only**: 5,000 fake rows with the same 36 columns as the real metadata and fake accessions (`SRRSYN…`, `PRJSYN…`). The real gutMAP metadata will replace them in a later release.

## Features

| | |
| --- | --- |
| **Filters with live counts** | OR within a filter, AND across filters; every option shows how many samples it would give. Unknown values are always shown, never silently dropped. Active filters appear as chips, and the URL holds the selection, so any view can be bookmarked or shared. |
| **Landing atlas** | Headline numbers from the data and an interactive sample atlas that zooms from countries to studies to single samples; clicking a country or study twice opens the dashboard filtered to it. |
| **World map** | Samples per country for the current selection (log or linear scale); click a country to filter by it. With a country filter only the selected countries are coloured. A table view is the accessible alternative. |
| **Distributions and completeness** | Age, BMI, sex, antibiotics, health state, samples per study and sequencing depth, each with its unknown share, plus a metadata-completeness figure per field. |
| **Sample table** | Virtualised table of the whole selection with sorting and a column picker (41 fields). Study accessions link to ENA, PMIDs to PubMed. |
| **Download modal** | Sample IDs (TXT/CSV) or a metadata table (CSV) with chosen columns, and a manifest that shows samples, studies, countries, file name, size and a preview before anything is downloaded. |
| **Ask in plain English** | Type *"healthy women from Germany aged 30 to 50"*, then refine. An open-source LLM (Qwen3-4B via WebLLM on WebGPU) runs **in the browser** and only sets filters; all numbers still come from the dashboard. |
| **Dark and Paper themes** | A scientific figure style in a dark default and a light "paper" theme; the choice is remembered. |
| **Accessibility** | Full keyboard use, a skip link, live announcements of the selection size, text descriptions for charts, a table alternative to the map; axe-core checks in CI. |

<table>
  <tr>
    <td width="33%"><img src="docs/assets/screenshot-dashboard-filtered.png" alt="Dashboard with sex and country filters: only the selected countries are coloured on the map"></td>
    <td width="33%"><img src="docs/assets/screenshot-ask.png" alt="Ask panel after one question: the model set age, sex and country filters and confirmed them in one sentence"></td>
    <td width="33%"><img src="docs/assets/screenshot-download-modal.png" alt="Download selection modal with content, format, columns and a manifest with a preview"></td>
  </tr>
  <tr>
    <td align="center"><sub>Filters, chips and the map</sub></td>
    <td align="center"><sub>Ask in plain English</sub></td>
    <td align="center"><sub>Download selection</sub></td>
  </tr>
</table>

## Architecture

```mermaid
flowchart LR
  subgraph build["Data pipeline (Python 3.12, polars, pandera)"]
    csv["Metadata CSV<br/>(synthetic in the repo)"] --> norm["Normalise and validate<br/>unknowns, age in years,<br/>countries, health vocabulary"]
    norm --> out["samples.parquet<br/>+ JSON lookups"]
  end
  out -->|"bundled with the site<br/>(S3 later, ADR 0008)"| pages
  subgraph pages["Static site on GitHub Pages (TypeScript, React, Vite)"]
    ui["UI: landing, filters,<br/>table, download"]
    worker["Web Worker<br/>hyparquet + filter engine<br/>on typed arrays"]
    charts["ECharts<br/>map and plots"]
    llm["LLM worker<br/>WebLLM + WebGPU (Ask)"]
    ui <-->|"filters / results"| worker
    ui --> charts
    ui <-->|"question / filter intent"| llm
  end
```

- Everything heavy (download, Parquet parsing, filtering) runs in a Web Worker; filters are evaluated on dictionary-encoded typed arrays with cached per-field masks ([architecture](docs/architecture.md)).
- The Ask model loads in its own worker only after the user agrees to the one-time download; its output is constrained to a JSON schema and validated against the dashboard's vocabulary.
- Key decisions are recorded as ADRs: [static client-side app](docs/adr/0002-static-client-side-architecture-on-github-pages.md), [stack](docs/adr/0003-stack-python-pipeline-typescript-react-frontend.md), [Parquet and worker filter engine](docs/adr/0004-parquet-and-web-worker-filter-engine.md), [ECharts](docs/adr/0005-visualisation-with-echarts.md), [S3 storage](docs/adr/0008-s3-data-storage-with-local-emulation.md), [normalisation and unknowns](docs/adr/0009-normalisation-and-unknown-values.md), [in-browser LLM](docs/adr/0012-in-browser-llm-for-ask-mode.md), [design direction](docs/adr/0014-dashboard-design-direction.md) and [more](docs/adr/).

## Quick start

Prerequisites: [uv](https://docs.astral.sh/uv/) (installs Python 3.12), Node.js 24 LTS with pnpm via corepack. Details in the [development guide](docs/development.md).

```bash
# Python pipeline: install, then build the demo data into site/public/data
uv sync
uv run python -m pipeline build

# Web app
pnpm -C site install
pnpm -C site dev          # http://localhost:5173/gutmap-dashboard/
```

Open `?view=explore` for the dashboard and `?view=explore&askModel=fake` to try Ask without downloading a model.

## Repository layout

```
pipeline/            Python data pipeline (src/pipeline) and its pytest suite
site/                TypeScript + React + Vite app
  src/engine/        filter engine (typed arrays)
  src/worker/        data-loading Web Worker
  src/features/      landing, filters, map, plots, table, export, ask
  e2e/               Playwright end-to-end and axe accessibility tests
  scripts/           bundle-size budget, coverage badges, geo preparation
data/synthetic/      fake metadata (5,000 rows, real schema)
docs/                spec, roadmap, ADRs, architecture, data rules, user guide
.github/workflows/   CI, release-please, deploy to GitHub Pages
```

## Testing and quality

| Check | Tooling | Run locally |
| --- | --- | --- |
| Pipeline unit and data tests (300) | pytest, pandera, moto (local S3) | `uv run pytest` |
| Pipeline coverage (lines + branches, gate 95 %) | pytest-cov | `uv run pytest --cov --cov-report=html` |
| Site unit and component tests (740+) | Vitest, Testing Library | `pnpm -C site test` |
| Site coverage (thresholds in `vite.config.ts`) | Vitest, v8 | `pnpm -C site coverage` |
| End-to-end and accessibility (70) | Playwright, axe-core (WCAG 2.2 A/AA) | `pnpm -C site e2e` |
| Lint, format, types | ruff, mypy (strict), oxlint, Prettier, tsc | see the [development guide](docs/development.md#commands) |
| Bundle-size budgets (gzip, per chunk) | `site/scripts/check-bundle-size.mjs` | `node site/scripts/check-bundle-size.mjs` |

The data rules are tested where they matter most: the pipeline never drops or reorders rows (row count in equals row count out), empty values become an explicit `unknown`, ages are converted to years, and countries and health statuses map through controlled vocabularies whose loaders reject inconsistent entries. CI runs all of the above on every pull request; both jobs are required checks, and each publishes a coverage summary and HTML report.

Lighthouse (median of 3, synthetic data, Phase 9): landing **99** desktop / **97** mobile, dashboard **100** / **90** performance; **100** accessibility and best practices.

## Data and privacy

- **Synthetic data only in the repository and the demo.** The real gutMAP metadata are not public yet; they stay out of git, CI and deploys until the project owner decides otherwise. Real data will be read from AWS S3 through configuration ([ADR 0008](docs/adr/0008-s3-data-storage-with-local-emulation.md)).
- **No backend.** Filtering happens in your browser. Ask runs the language model on your own device: questions never leave it, and only the public model files are downloaded (about 2.3 GB, once, after you agree).
- Normalisation rules and vocabularies are documented in [`docs/data/`](docs/data/); input CSVs are never edited by hand.

## Releases and deploy

Every change goes through a pull request with a [Conventional Commits](https://www.conventionalcommits.org) title. [release-please](https://github.com/googleapis/release-please) keeps a release PR with the next version and the [changelog](CHANGELOG.md); merging it tags `vX.Y.Z`, and the tag is built and deployed to [GitHub Pages](https://tomasz-lab.github.io/gutmap-dashboard/). Merges to `main` alone never deploy, and any earlier tag can be redeployed to roll back ([ADR 0006](docs/adr/0006-git-workflow-ci-and-release-policy.md)). The coverage badges above are generated during that deploy.

## Documentation

| Document | Contents |
| --- | --- |
| [User guide](docs/user-guide.md) | How to use the landing page, filters, map, plots, table, export and Ask |
| [Specification](docs/spec.md) | Product spec, the source of truth for the UI and behaviour |
| [Roadmap](docs/roadmap.md) | Phases, status and results |
| [Architecture](docs/architecture.md) | Data flow, filter engine, worker protocol, Ask internals |
| [Architecture decision records](docs/adr/) | Why things are the way they are |
| [Development guide](docs/development.md) | Setup, commands, CI, releases |
| [Data contract](docs/data/output-schema.md) | Files the pipeline writes for the site |
| [Data dictionary](docs/data/dictionary.md) and [health vocabulary](docs/data/health-vocabulary.md) | Normalisation rules |
| [Research](docs/research.md) | Why the stack was chosen |

## Credits and citation

The samples come from many independent studies. The dashboard keeps each sample's study, BioProject accession and PubMed ID visible in the table and in every export, so please **cite the original studies** of the samples you use.

<!-- TODO: add the gutMAP paper citation once it is published. -->
*gutMAP paper citation: to be added on publication.*

## License

[Apache License 2.0](LICENSE)
