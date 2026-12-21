# 0011. Landing hero: a "sample atlas" figure drawn with a small Canvas 2D engine

- Status: accepted
- Date: 2026-12-20

## Context

The landing page (ADR 0010, spec "Landing page") needs a hero that is a first-impression "wow" but still reads as science: an interactive map that links the world, the gut and the microbiome, where a click leads into the dashboard filtered (issues #98, #100, #102–#104). It must work on synthetic data now and on ~97k real samples later, stay fully static (ADR 0002), keep the dashboard's initial bundle unchanged, respect reduced motion, and have a keyboard and screen-reader alternative.

Prototypes (standalone pages on the synthetic data, reviewed by the owner):

1. **A, "microbe map"**: a world map made of glowing, wriggling microbes that swarm to countries. Owner: good direction, but too neon, too many badges, the microbes look like locusts.
2. **A2, "scientific"**: the same idea as a scientific figure (Fig. 1 frame, graticule, lat/lon ticks, scale bar, marginal histograms, legend) with still phase-contrast-style cells and semantic zoom; intro: a schematic colon section that zooms out into the world. Owner: layout, zoom, fonts and style approved; the gut-to-world transition still looked like a swarm.
3. Three replacement intros for A2: **A3-1 "the atlas grows"** (the figure plots itself: graticule and coastlines draw in, studies appear in order of publication year with a cumulative step chart), A3-2 and A3-3 (other gut links). Owner picked **A3-1**.

Technology options for the chosen concept:

- **SVG/DOM**: easy hit testing and styling, but ~10k animated cells (land stipple + one cell per sample) are too many DOM nodes.
- **ECharts** (already in the dashboard): good for the dashboard map, but a 200 kB lazy chunk, and custom cell sprites, semantic zoom and the intro would fight its abstractions.
- **WebGL (raw or a library such as deck.gl/regl)**: fastest, but a new dependency or a lot of low-level code for a few thousand sprites; harder to make crisp text and hairlines.
- **Canvas 2D, vanilla**: pre-rendered sprites stamped with `drawImage`, cells culled to the viewport; the prototypes measured ~1–2 ms JS per frame at 1440×900, DPR 2. No dependencies.

## Decision

The hero is **"Fig. 1", a sample atlas** (A2 + the A3-1 intro), drawn by a **vanilla Canvas 2D engine** in the lazy landing chunk; React renders everything around it.

- **Figure:** Natural Earth I projection; land drawn as still microbe cells (rods, dividing rods, cocci, diplococci, chains, vibrios, spirilla) whose density and viridis colour scale with samples per country. Semantic zoom: **Countries** (×1–2.4) → **Studies** (×2.4–16, each (country, study) pair is a colony with one cell per sample, labelled with its BioProject accession and n) → **Samples** (×16–90, one cell per sample coloured by health status, with a hover card). Hairline frame, graticule, lat/lon ticks, scale bar, marginal histograms, legend and level indicator. No glow, no additive blending; viridis and Okabe-Ito only for data (the chart tokens).
- **Intro "the atlas grows" (~5 s):** graticule and coastlines draw in, then the studies are added in order of publication year (no year last, "n.r."), with a year readout and a cumulative-samples step chart; the counters on the left count up from the same state. Skippable (button, click, wheel, key). Nothing moves across the screen.
- **Clicks:** first click on a country or colony zooms to it and opens an inspector; a second click, Enter, or the inspector's "Open … in dashboard" opens the dashboard through `openDashboard()` with `country_iso3` or `study_accession` as the filter. (One extra click compared with the spec's first draft, so a click can be used to explore; the country index keeps one-click access.)
- **Data:** a new pipeline output `landing.json` (studies with per-country breakdown and health counts, plus up to 8,000 sample points sampled deterministically and stratified by (study, country); `docs/data/output-schema.md`). Every number shown is a full count; the points only draw cells. Per-country totals come from `summary.json`. The landing never reads `samples.parquet` for itself (the dashboard preload still does, #105).
- **Code:** `site/src/features/landing/atlas/` — `projection.ts`, `palette.ts`, `sprites.ts`, `model.ts` (data → model, pure), `scene.ts` (layout, cells, colonies, intro schedule; pure, seeded), `engine.ts` (camera, input, hit testing, render loop). React (`AtlasFigure.tsx`) owns the caption, levels, legend, controls, inspector, hover card and live region; the counters read the intro totals from a tiny external store, so the page does not re-render per frame.
- **Dark only:** the landing has its own dark palette, scoped to `.landing` (the figure is designed for a dark ground); the dashboard keeps its light/dark themes.
- **Accessibility and motion:** the canvas is focusable (arrows pan, +/− zoom, 0 resets, Enter opens, Escape clears); a "Go to country" select; "Table 1", every sampled country as a button below the figure (one click opens the dashboard). Counters expose their final values as text. Reduced motion: no intro, final numbers, frames drawn only on demand. The frame loop pauses when the tab is hidden or the figure is off-screen. Below 760 px wide the figure is hidden and Table 1 is the way in.

## Consequences

- No new dependency. The landing chunk is ~18.5 kB gzip (budget 22 kB) plus ~3.5 kB CSS; the dashboard's initial JS is unchanged. `landing.json` is ~25 kB gzip on the synthetic data and ~40 kB for ~97k samples / 400 studies (a test keeps it under 150 kB).
- The engine is custom code (~1,000 lines) that we maintain; pure parts (model, scene, projection) are unit-tested, the rest by e2e.
- With real data the deepest zoom shows a stratified subset of runs (the caption and footnote say so); counts stay exact.
- Colony placement is greedy and random-sampled: tiny countries can still get overlapping colonies or colonies reaching over a border.
- A light landing theme, a different intro or WebGL would be a new ADR.

## Update (2026-12-21, #173): sheen on opening the dashboard

When the landing opens the dashboard (Start exploring, a second click or Enter on a selection, or an inspector's "Open … in dashboard"), the figure plays one **sheen** of 560 ms before the switch. A soft off-white band (normal blending, peak alpha 0.15, clipped to the plot) sweeps left → right, or spreads as a ring from the selected country, colony or sample. The cells it passes are overdrawn with their lighter sprite and keep a faint lit level. The hairline frame lerps towards the button's border colour and back. This is the one exception to "nothing moves across the screen": a single sweep that answers the click, not a loop. It still uses no glow and no additive blending. The figure ends evenly lit, so the view transition never captures a half-drawn band. Reduced motion, a hidden tab and an off-screen figure skip it. Table 1 opens without it. The switch is then a short dip (landing out with a 1.5% scale-down, dashboard in on top) instead of the default cross-fade, so the two layouts are no longer double-exposed. Code: `atlas/sheen.ts` (pure timing), `SampleAtlas.sheen()`, `explore.ts` (sheen → one navigation per visit), and `route.ts` with the scoped rules in `index.css`.
