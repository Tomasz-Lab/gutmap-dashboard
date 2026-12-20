# Roadmap to v0.1

The dashboard is built in phases. Each phase is a GitHub milestone with a tracking issue (`epic`) and task issues; a phase is done when its exit criteria are met, docs are updated and the work is merged on `main`. Work only on the current phase. Source of truth for behaviour: `docs/spec.md`; decisions: `docs/adr/`.

Status legend: ⬜ not started · 🟨 in progress · ✅ done

| Phase | Goal | Release | Status | Tracking |
| --- | --- | --- | --- | --- |
| Phase 0 – Foundations & delivery pipeline | Working repo skeleton and the full delivery path (PR → CI → release → deploy) before any feature work. | v0.0.1 | ✅ | [#40](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/40) |
| Phase 1 – Data pipeline | Turn the raw metadata CSV into one clean, validated, typed table plus lookups the browser can load. | v0.0.x | ✅ | [#41](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/41) |
| Phase 2 – App shell & data loading | The page layout from the spec, data loaded in a Web Worker, and a tested filter engine behind summary counters. | v0.0.x | ✅ | [#42](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/42) |
| Phase 3 – Filters | All v0.1 filters with live counts, chips, reset and shareable URLs. | v0.0.x | ✅ | [#43](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/43) |
| Phase 4 – World map | Interactive choropleth of the current selection that also acts as the country filter. | v0.0.x | ✅ | [#44](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/44) |
| Phase 5 – Plots & completeness | Distribution plots and metadata completeness for the current selection, always showing unknown. | v0.0.x | ✅ | [#45](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/45) |
| Phase 6 – Sample table, export & v0.1.0 | Inspect and export the selection; polish and ship v0.1.0. | v0.1.0 | ✅ | [#46](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/46) |
| Phase 7 – Landing page | Animated landing page with an interactive "wow" map that leads into the dashboard. | v0.2.0 | ✅ | [#107](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/107) |
| Phase 8 – Ask (in-browser LLM) | Ask the dashboard in plain English; an open-source LLM in the browser sets the filters and handles follow-ups. | v0.3.0 | ✅ | [#120](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/120) |
| Phase 9 – Dashboard redesign | Dashboard restyled to match the landing (figure style, dark/paper themes), prominent download with a configuration modal. | v0.4.0 | ✅ | [#133](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/133) |

## Phase 0 – Foundations & delivery pipeline

**Goal:** Working repo skeleton and the full delivery path (PR → CI → release → deploy) before any feature work.

**Exit criteria:** A placeholder page is released as v0.0.1 on GitHub Pages through release-please and the tag deploy; `main` is protected; CI runs on every PR.

**Release:** v0.0.1

| ID | Task | Issue | Status |
| --- | --- | --- | --- |
| P0.1 | Scaffold the Python pipeline project | [#1](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/1) | ✅ |
| P0.2 | Scaffold the frontend (Vite + React + TypeScript) | [#2](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/2) | ✅ |
| P0.3 | CI workflow for pipeline and site on every PR | [#3](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/3) | ✅ |
| P0.4 | Release automation with release-please | [#4](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/4) | ✅ |
| P0.5 | Deploy workflow: tag → GitHub Pages, manual rollback | [#5](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/5) | ✅ |
| P0.6 | Repo hygiene: branch protection, templates, pre-commit | [#6](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/6) | ✅ |
| P0.7 | First release v0.0.1 through the full flow | [#7](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/7) | ✅ |

## Phase 1 – Data pipeline

**Goal:** Turn the raw metadata CSV into one clean, validated, typed table plus lookups the browser can load.

**Exit criteria:** `uv run python -m pipeline build` turns the raw CSV into `samples.parquet` + JSON lookups with zero rows lost, all checks green; CI runs the same pipeline on the synthetic dataset and ships it into the site build.

**Release:** v0.0.x

| ID | Task | Issue | Status |
| --- | --- | --- | --- |
| P1.1 | ~~Synthetic fixtures~~ — done: `data/synthetic/metadata_synthetic.csv` | [#8](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/8) | ✅ |
| P1.2 | Normalise core fields and explicit unknowns | [#9](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/9) | ✅ |
| P1.3 | Country → ISO3 and continent | [#10](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/10) | ✅ |
| P1.4 | Controlled vocabulary for health status (owner review) | [#11](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/11) | ✅ |
| P1.5 | Output schema, Parquet + lookups writer, CLI | [#12](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/12) | ✅ |
| P1.6 | Data completeness report (local) | [#13](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/13) | ✅ |
| P1.7 | CI builds the synthetic dataset into the site | [#14](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/14) | ✅ |
| P1.8 | Local S3 emulator (moto) with bucket, CORS and synthetic data | [#57](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/57) | ✅ |
| P1.9 | Pipeline reads from and publishes to S3 | [#58](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/58) | ✅ |

## Phase 2 – App shell & data loading

**Goal:** The page layout from the spec, data loaded in a Web Worker, and a tested filter engine behind summary counters.

**Exit criteria:** The deployed app loads the dataset off the main thread and shows the summary counters; the filter engine is fully unit-tested; Playwright smoke and bundle budget run in CI.

**Release:** v0.0.x

| ID | Task | Issue | Status |
| --- | --- | --- | --- |
| P2.1 | Layout and design system | [#15](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/15) | ✅ |
| P2.2 | Load Parquet in a Web Worker | [#16](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/16) | ✅ |
| P2.3 | Filter engine core with tests | [#17](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/17) | ✅ |
| P2.4 | Summary counters | [#18](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/18) | ✅ |
| P2.5 | Playwright smoke test and performance budget in CI | [#19](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/19) | ✅ |
| P2.6 | Site loads data from a configurable URL (bundled / local S3 / AWS) | [#59](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/59) | ✅ |

## Phase 3 – Filters

**Goal:** All v0.1 filters with live counts, chips, reset and shareable URLs.

**Exit criteria:** Every v0.1 filter works per spec, shows per-option counts under the other filters, and the full filter state round-trips through the URL.

**Release:** v0.0.x

| ID | Task | Issue | Status |
| --- | --- | --- | --- |
| P3.1 | Checkbox filters: sex, antibiotics | [#20](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/20) | ✅ |
| P3.2 | Range filters: age, BMI, sequencing depth | [#21](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/21) | ✅ |
| P3.3 | Searchable multi-selects: continent/country, health state, study | [#22](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/22) | ✅ |
| P3.4 | Live counter, filter chips, Reset all | [#23](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/23) | ✅ |
| P3.5 | Filter state in the URL | [#24](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/24) | ✅ |

## Phase 4 – World map

**Goal:** Interactive choropleth of the current selection that also acts as the country filter.

**Exit criteria:** Map behaves as in the spec: log/linear scale, grey zeros, counts, tooltip, click-to-toggle, zoom/pan, outlines; with a country filter only the selected countries are coloured (#159).

**Release:** v0.0.x

| ID | Task | Issue | Status |
| --- | --- | --- | --- |
| P4.1 | Choropleth with Natural Earth geometry | [#25](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/25) | ✅ |
| P4.2 | Map labels, tooltip, zoom and pan | [#26](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/26) | ✅ |
| P4.3 | Map as country filter | [#27](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/27) | ✅ |

## Phase 5 – Plots & completeness

**Goal:** Distribution plots and metadata completeness for the current selection, always showing unknown.

**Exit criteria:** All v0.1 plots and completeness bars render from engine results and update on every filter change.

**Release:** v0.0.x

| ID | Task | Issue | Status |
| --- | --- | --- | --- |
| P5.1 | Histograms: age, BMI, sequencing depth | [#28](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/28) | ✅ |
| P5.2 | Bar charts: health state, study, sex, antibiotics | [#29](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/29) | ✅ |
| P5.3 | Metadata completeness bars | [#30](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/30) | ✅ |

## Phase 6 – Sample table, export & v0.1.0

**Goal:** Inspect and export the selection; polish and ship v0.1.0.

**Exit criteria:** Table and export work on the full selection; accessibility and performance checked; v0.1.0 released.

**Release:** v0.1.0

| ID | Task | Issue | Status |
| --- | --- | --- | --- |
| P6.1 | Sample table with sorting, paging and column picker | [#31](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/31) | ✅ |
| P6.2 | Export bar: sample IDs and metadata | [#32](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/32) | ✅ |
| P6.3 | Accessibility and performance pass | [#33](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/33) | ✅ |
| P6.5 | Study filter: PubMed link per study | [#89](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/89) | ✅ |
| P6.4 | User guide and release v0.1.0 | [#34](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/34) | ✅ |

## Phase 7 – Landing page

**Goal:** an animated landing page that makes a strong first impression and leads into the dashboard: animated gutMAP wordmark, headline numbers from the data, an interactive map that mixes the world, the gut and the microbiome (not a plain globe; clicking it opens the dashboard filtered), and a Start exploring button.

**Exit criteria:** landing live with data-driven numbers, interactive map and CTA; shared filter links still open the dashboard directly; v0.2.0 released. Out of scope: a dedicated mobile layout (owner decision).

**Order:** P7.1 → (P7.2, P7.3, P7.4 in parallel) → (P7.5, P7.6, P7.7 in parallel) → P7.8 → P7.9.

| ID | Task | Issue | Status |
| --- | --- | --- | --- |
| P7.1 | Research: landing concepts and interactive map prototypes (owner picks) | [#98](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/98) | ✅ |
| P7.2 | Spec and ADR for the landing route | [#99](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/99) | ✅ |
| P7.3 | Design: wordmark, motion and microbe motifs (owner approves) | [#100](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/100) | ✅ |
| P7.4 | Pipeline: headline stats (`summary.json`) | [#101](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/101) | ✅ |
| P7.5 | Interactive hero map, clicks open the filtered dashboard | [#102](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/102) | ✅ |
| P7.6 | Animated headline counters | [#103](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/103) | ✅ |
| P7.7 | Start exploring button with hover effect | [#104](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/104) | ✅ |
| P7.8 | Transition from landing to dashboard (data preloaded) | [#105](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/105) | ✅ |
| P7.9 | Landing accessibility, budgets, e2e and release v0.2.0 | [#106](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/106) | ✅ |

## Phase 8 – Ask (in-browser LLM)

**Goal:** users can type what they want in English instead of clicking filters; an open-source LLM running in the browser (no server, ADR 0002) turns the question into filter settings and handles follow-ups. The filter panel keeps working side by side.

**Decisions taken by the orchestrator on the owner's behalf (2026-12-20):** runtime WebLLM in our own worker, weights from the Hugging Face CDN, Ask hidden without WebGPU (ADR 0012); default model = smallest of Qwen3.5-2B / Qwen3-4B meeting the targets; targets single-turn ≥ 85 %, per turn ≥ 75 %, invalid ≤ 2 % (#113).

**Owner decisions (2026-12-20):** in-browser model; it only sets filters and confirms in one sentence, with multi-turn context; English questions; release after Phase 7. Numbers are always computed by the dashboard, never by the model.

**Exit criteria:** Ask mode works in supported browsers at the agreed eval accuracy, degrades gracefully elsewhere and never blocks the dashboard; v0.3.0 released.

**Order:** (P8.1, P8.3, P8.4 in parallel) → P8.2 → (P8.5, P8.6) → (P8.7, P8.8) → P8.9.

| ID | Task | Issue | Status |
| --- | --- | --- | --- |
| P8.1 | Research: in-browser LLM spike (runtime, model, structured output; owner decides) | [#111](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/111) | ✅ |
| P8.2 | Spec and UX for Ask mode (owner approves) | [#112](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/112) | ✅ |
| P8.3 | Evaluation set for questions → filters (owner sets target accuracy) | [#113](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/113) | ✅ |
| P8.4 | Filter intent schema, validator and vocabulary hints | [#114](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/114) | ✅ |
| P8.5 | LLM worker: load, cache, prompt, constrained generation | [#115](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/115) | ✅ |
| P8.6 | Ask panel UI | [#116](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/116) | ✅ |
| P8.7 | Multi-turn conversation context | [#117](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/117) | ✅ |
| P8.8 | Capability detection and fallback | [#118](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/118) | ✅ |
| P8.9 | Ask quality gate, docs and release v0.3.0 | [#119](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/119) | ✅ |
| P8.10 | Follow-up: more blind multi-turn conversations in the eval set (held-out per turn 6/13) | [#150](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/150) | ⬜ |

## Phase 9 – Dashboard redesign

**Goal:** the dashboard looks like the landing page (scientific figure style), and export, the main goal of the app, is impossible to miss.

**Owner request (2026-12-20):** restyle the dashboard and its map to match the landing; a much more visible download button that signals when the selection changes; a modal that shows exactly what will be downloaded. Design decisions delegated to the orchestrator (ADR 0014).

**Exit criteria:** dashboard matches the ADR 0014 mock in dark and paper themes; Lighthouse ≥ 90 performance and 100 accessibility/best practices on landing and dashboard; v0.4.0 released.

**Result:** Lighthouse (median of 3, synthetic data) landing 99 desktop / 97 mobile, dashboard 100 / 90; accessibility and best practices 100.

| ID | Item | Issue | Status |
| --- | --- | --- | --- |
| P9.1 | Design direction (ADR 0014) and spec | [#137](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/137) | ✅ |
| P9.2 | Design tokens, dark/paper theme and layout shell | [#138](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/138) | ✅ |
| P9.3 | Dashboard map as the landing-style Fig. 1 | [#139](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/139) | ✅ |
| P9.4 | Plots, completeness and table in the figure style | [#140](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/140) | ✅ |
| P9.5 | Prominent Download button with a selection cue | [#141](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/141) | ✅ |
| P9.6 | Export configuration modal | [#142](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/142) | ✅ |
| P9.7 | Quality gate, docs and release v0.4.0 | [#143](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/143) | ✅ |

## Backlog (v0.2+)

| ID | Item | Issue |
| --- | --- | --- |
| B1 | Download command and data-type selection | [#35](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/35) |
| B2 | Filters: data available, MAGs per sample | [#36](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/36) |
| B3 | Plots as filters (click and brush) | [#37](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/37) |
| B4 | Age histogram split by sex | [#38](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/38) |
| B5 | PR preview deploys | [#39](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/39) |
| B6 | Go live on AWS: bucket, public `dashboard/` prefix, CORS, OIDC deploy role, optional CloudFront | [#60](https://github.com/Tomasz-Lab/gutmap-dashboard/issues/60) |

## Open inputs from the project owner

- Approve the health-status vocabulary (P1.4).
- Decide when the raw data may be published (until then: only `data/synthetic/` is in the repo and deployed).
- S3 layout, file sizes and MAG counts per sample (unblocks B1, B2).
- AWS account details and approval to go live on S3 (B6). Local development uses the moto S3 emulator (ADR 0008).
