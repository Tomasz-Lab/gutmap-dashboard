# 0014. Dashboard design direction: the landing's "figure" look, dark first, with a paper theme

- Status: accepted
- Date: 2026-12-20

## Context

The owner approved the landing page's look (ADR 0011): a dark graphite ground, one off-white ink, hairlines instead of cards and shadows, a serif for prose, mono uppercase labels, "Fig. 1" captions, and colour used only for data (viridis for counts, Okabe-Ito for categories). The dashboard (`?view=explore`) still has the v0.1 look: light grey page, white cards with 12 px radii and shadows, a blue accent, sans-serif everywhere, and an export bar of five small equal buttons. Going from the landing to the dashboard feels like moving to a different product. Phase 9 (#133, v0.4.0) restyles the dashboard. The owner asked for:

- the same typography and palette as the landing, in a calm, scientific "figure" style;
- a map coloured like the landing;
- a much more visible Download button that gives a calm cue when the selection changes;
- a download modal that shows exactly what will be downloaded.

The owner delegated the design decisions. This ADR records them so P9.2–P9.6 (#138–#142) can build from one source. `docs/spec.md` ("Look & feel", "World map", "Export") describes the behaviour.

**Audit of the dashboard against the landing (v0.2.0 screenshots, 1440×900):**

| Aspect | Landing | Dashboard today |
| --- | --- | --- |
| Ground | `#0f1012` graphite, dark only | `#f6f7f9` light by default, dark only through the OS setting |
| Containers | none; 1 px hairlines `#2a2d32` | white cards, 12 px radius, drop shadows |
| Type | sans for UI, Charter-style serif for prose and captions, mono uppercase labels with tracking | sans only; sentence-case labels |
| Numbers | 36 px light weight, tabular figures | 28 px semibold, in cards |
| Accent | none in the UI (`#8ea2ff` for focus only); primary action is an outlined button that fills with paper | blue `#3451d1` for links, sliders, the selected count and the primary button |
| Map | Natural Earth I, frame, graticule, lat/lon ticks, viridis `#3b528b`→`#fde725` (high = bright) | ECharts default equirectangular, no frame; viridis runs dark→light in the light theme and light→dark in the dark theme (opposite directions) |
| Charts | — | ECharts defaults with a blue single series, grid lines, no figure numbers |
| Export | — | five equal small buttons plus a select; the disabled "Download command" is the only filled button, so the eye goes to the one action that does nothing |

**Fonts.** The landing downloads no fonts. It uses system stacks only: `--font-sans` (system-ui), `--font-mono` (ui-monospace / SF Mono / Menlo / Consolas), and `--l-serif` (`Charter, 'Iowan Old Style', 'Source Serif Pro', Georgia, serif`). Charter ships with macOS and iOS. Windows and most Linux desktops fall back to Georgia (or Source Serif where it is installed), which is an acceptable fallback.

## Options considered

1. **Dark only, like the landing.** Pros: one palette, the closest match to the landing, fewer tokens to test. Cons: removes a theme users have today; dark pages print badly and are hard to read in daylight and on projectors; researchers paste screenshots into light slides and papers.
2. **Keep the OS-driven light/dark switch and restyle both.** Pros: no new mechanism. Cons: a light-OS user goes from the dark landing to a light dashboard, the jarring change the owner wants gone. "Dark first" would mean nothing.
3. **Dark by default, with a "paper" theme chosen in the header (chosen).** Pros: the dashboard opens looking like the landing. The paper theme is the same design printed on paper: warm off-white, the same hairlines and type, ink-filled primary button. It is good for daylight, projectors and figure screenshots. Cons: a small theme switch (attribute + `localStorage` + a pre-paint inline script). Charts must react to the attribute instead of `matchMedia`. `theme.test.ts` must parse a new token layout.
4. **Cards kept, only recoloured.** Pros: least work. Cons: it would still not look like the landing; cards and shadows were exactly what the landing replaced.
5. **A web font (e.g. self-hosted Source Serif 4 / IBM Plex Mono) for identical rendering on every OS.** Pros: the same glyphs everywhere. Cons: 60–150 kB of font files, a layout shift or FOIT, and the landing (already approved) does not use one. Rejected; see the performance note.
6. **For the export, keep the five buttons and only make one bigger.** Pros: one click per format. Cons: still unclear what a file contains (columns, order, size); the owner explicitly asked for a modal that shows it. Rejected in favour of one Download button plus a modal. The modal keeps one click for a repeat download (Enter on the primary button) and remembers the last choice.
7. **Selection cue as a badge with "new" or a toast.** Pros: obvious. Cons: noisy, competes with the counters, toasts steal attention and need dismissal. Rejected in favour of one pulse plus the count in the button.

## Decision

### 1. One set of tokens for landing and dashboard

`site/src/styles/tokens.css` stays the single source of truth. **Existing token names keep their names and get new values.** Components and `theme.test.ts` already read `--color-bg`, `--color-surface`, `--color-text-*`, `--color-accent*`, `--color-border-strong` and `--chart-*`, so P9.2 is mostly a value swap, not a rename. Only the tokens marked _new_ are added. The landing's `--l-*` variables become aliases of these tokens (`--l-bg: var(--color-bg)` and so on), so `.landing` keeps its own names but has no separate palette. `features/landing/atlas/palette.ts` keeps raw hex for the canvas (`BG`, `INK`, `SUBTLE`, `VIRIDIS`, `HEALTH_CATEGORIES`), with a comment that these hex values must stay equal to the dark tokens. A unit test compares them.

**Theme mechanism.**

- `:root, .landing { … }` holds the **dark** values, so dark is the default. Declaring them on `.landing` too keeps the landing dark: a custom property set on `.landing` itself wins over the paper value it would otherwise inherit from `<html>`.
- `:root[data-theme='paper'] { … }` holds the paper values.
- The `@media (prefers-color-scheme: dark)` block is removed. The OS setting no longer picks the theme, because the landing ignores it too.
- A header switch ("Dark" / "Paper", a two-option segmented control with `aria-pressed`) writes `localStorage['gutmap-theme']`.
- A ~200-byte inline script in `index.html` sets `data-theme` before first paint, so there is no flash.
- The landing always uses the dark set (via the `.landing` selector above), as ADR 0011 says the landing is dark only.
- `useChartTheme` and `mapOption.ts` stop listening to `matchMedia('(prefers-color-scheme: dark)')`. They watch `data-theme` on `<html>` with a `MutationObserver` (or a small theme store) and re-read the tokens.
- `color-scheme` is `dark` on `:root` and `light` under `[data-theme='paper']`, so native controls and scrollbars follow.
- `theme.test.ts` splits tokens.css at `:root[data-theme='paper']` instead of the media query: the first block is dark, then paper is dark overridden by the paper block. Every pair listed under "Accessibility" below is asserted in both themes.

**Token table** (P9.2 implements this as is; hex in lowercase so the test parser reads it):

| Token | Dark (default) | Paper | Use |
| --- | --- | --- | --- |
| `--color-bg` | `#0f1012` | `#f4f2ec` | page ground (landing `--l-bg`) |
| `--color-surface` | `#16181b` | `#fbfaf6` | figure plots, inputs, export bar (landing `--l-surface`) |
| `--color-surface-raised` | `#1b1d21` | `#ffffff` | modal, popovers, tooltips |
| `--color-surface-sunken` | `#121315` | `#eeebe4` | table header, code block, slider track |
| `--color-border` | `#2a2d32` | `#d6d3ca` | hairlines: frames, rules, dividers (landing `--l-line`); decorative only |
| `--color-border-soft` _new_ | `#1f2226` | `#e6e3db` | row dividers, graticule (landing `--l-line-soft`) |
| `--color-border-strong` | `#6e737a` | `#85827a` | edges of form controls (≥ 3:1, WCAG 1.4.11) |
| `--color-text` | `#e9e8e4` | `#17181a` | ink (landing `--l-text`) |
| `--color-text-muted` | `#a3a6ab` | `#4c4f54` | secondary text, captions (landing `--l-muted`) |
| `--color-text-subtle` | `#868a91` | `#5f6267` | mono labels, tick labels, footnotes (landing `--l-subtle`; lightened from `#7e838a`, see Accessibility) |
| `--color-accent` | `#8ea2ff` | `#2f47b8` | links, focus ring, selected-state outline; never a fill for large areas |
| `--color-accent-hover` | `#a9b8ff` | `#24399a` | link hover |
| `--color-accent-contrast` | `#0f1012` | `#ffffff` | text on an accent fill (skip link) |
| `--color-accent-soft` | `#1c2135` | `#e9ebf6` | selected option background, active filter chip |
| `--color-focus` | `#8ea2ff` | `#2f47b8` | 2 px focus outline, 2 px offset |
| `--color-primary` _new_ | `#eceae4` | `#17181a` | the one primary button (Download): paper on dark, ink on paper (landing `--l-paper`) |
| `--color-primary-hover` _new_ | `#ffffff` | `#2c2e32` | primary hover |
| `--color-primary-contrast` _new_ | `#101114` | `#fbfaf6` | text on primary |
| `--color-cue` _new_ | `#fde725` | `#21918c` | the selection-cue ring (viridis top, as the landing CTA's scan line; viridis mid on paper) |
| `--color-backdrop` | `rgb(0 0 0 / 0.6)` | `rgb(23 24 26 / 0.35)` | modal backdrop |
| `--color-danger` | `#ff8a80` | `#b42318` | errors |
| `--color-danger-soft` | `#2a1513` | `#fbeceb` | error background |
| `--color-danger-border` | `#7a2e27` | `#e8a29b` | error edge |
| `--chart-ink` _new_ | `#bdbcb7` | `#3d3f43` | single-series bars and histograms (one ink, like a printed figure) |
| `--chart-cat-1…7` | Okabe-Ito, unchanged | same | categorical data (see section 4) |
| `--chart-unknown` | `#8c939b` | `#838a92` | unknown / missing, always with the diagonal hatch |
| `--chart-empty` | `#2a2d32` | `#e2dfd7` | map land with zero samples in the selection |
| `--chart-seq-1…9` | viridis, unchanged | same | raw viridis steps |
| `--chart-map-low` _new_ | `var(--chart-seq-4)` `#2c728e` | `var(--chart-seq-5)` `#21918c` | map ramp, lowest count |
| `--chart-map-high` _new_ | `var(--chart-seq-9)` `#fde725` | `var(--chart-seq-1)` `#440154` | map ramp, highest count |
| `--chart-axis` | `#7e838a` | `#8a877f` | axis lines and ticks |
| `--chart-grid` | `#1f2226` | `#e6e3db` | optional value grid (off by default) |
| `--chart-text` | `var(--color-text-subtle)` | same | tick labels |
| `--font-sans` | system-ui stack, unchanged | same | UI text |
| `--font-serif` _new_ | `Charter, 'Iowan Old Style', 'Source Serif Pro', Georgia, serif` | same | lede, figure captions, footnotes (landing `--l-serif`) |
| `--font-mono` | ui-monospace stack, unchanged | same | labels, ticks, accessions, numbers in tables |
| `--font-size-2xs` _new_ | `0.65625rem` (10.5 px) | same | mono uppercase labels, ticks |
| `--font-size-xs` | `0.75rem` (12 px) | same | footnotes, hints |
| `--font-size-sm` | `0.8125rem` (13 px) | same | body of controls, table cells |
| `--font-size-md` | `0.875rem` (14 px) | same | body, figure captions (serif) |
| `--font-size-lg` | `1rem` (16 px) | same | section headings |
| `--font-size-xl` | `1.25rem` (20 px) | same | modal title |
| `--font-size-2xl` | `1.75rem` (28 px) | same | header wordmark |
| `--font-size-3xl` _new_ | `2.25rem` (36 px) | same | counters (weight 300, tabular) |
| `--font-weight-light` _new_ | `300` | same | counters, wordmark "gut" |
| `--font-weight-bold` _new_ | `650` | same | "Fig. n" labels, wordmark "MAP" |
| `--tracking-label` _new_ | `0.12em` | same | mono uppercase labels |
| `--hairline` _new_ | `1px solid var(--color-border)` | same | every frame and rule |
| `--space-1…12` | unchanged (4 px base) | same | spacing |
| `--radius-sm`, `--radius-md`, `--radius-lg` | `0` | same | no rounded corners (names kept so components need no edit) |
| `--radius-full` | `999px` | same | only dots: legend swatches, slider thumbs, radio buttons |
| `--shadow-sm`, `--shadow-md` | `none` | `none` | no elevation; hairlines separate |
| `--shadow-lg` | `none` | `0 12px 40px rgb(23 24 26 / 0.16)` | modal on paper only (dark uses the backdrop) |
| `--layout-sidebar-width` | `19rem` | same | filter column |
| `--layout-header-height` | `3.5rem` | same | header |
| `--layout-exportbar-height` _new_ | `4.5rem` | same | sticky export bar; also `scroll-padding-bottom` |
| `--duration-fast`, `--duration-normal` | `120ms`, `200ms` | same | hover, open |
| `--duration-cue` _new_ | `900ms` | same | the one pulse |
| `--easing-standard` | `cubic-bezier(0.2, 0, 0, 1)` | same | as landing `--l-ease` |

### 2. Typography and layout

- **Header** (one hairline below, no background change): the wordmark as on the landing, "gut" at weight 300 and "MAP" at 650, 28 px, followed by the mono label `DASHBOARD`. The `<h1>` keeps the accessible name "gutMAP dashboard". On the right: the data source as a mono label (`SYNTHETIC DATA · v0.4.0`), the Dark/Paper switch, Docs, GitHub.
- **Counters** as on the landing: a row of cells separated by hairlines (no cards), a mono label (`SAMPLES`, `STUDIES`, `COUNTRIES`), and the number at 36 px, weight 300, tabular. Samples show "of N" in subtle text when filtered.
- **Filter column:** no card. A hairline on its right edge, sticky, scrolls on its own. Each filter is a section with a mono uppercase label and a hairline above. Facet counts in mono, tabular, right-aligned. Checkboxes and inputs use `--color-border-strong` edges, square corners and `accent-color: var(--color-text)` for native controls. The age/BMI mini histograms use `--chart-ink` at 50 % opacity, and the selected range at full ink. Active filters are square chips with a hairline and a × button.
- **Sections** ("Distributions", "Samples") get a mono uppercase label with a hairline rule like the landing's `.rule` (tick marks are optional), not a card.
- **Prose** (figure captions, notes, the credit line) is serif, 14 px, muted. UI text stays sans.
- **Motion:** only the cue (section 6) and 120–200 ms hover/open transitions. No entrance animations in the dashboard.

### 3. Figure chrome for the map and the charts

Every visual is a numbered figure: **Fig. 1** the map; **Fig. 2a–g** the distributions (Age, BMI, Sex, Antibiotics, Health state, Samples per study, Sequencing depth); **Fig. 3** metadata completeness; **Table 1** the sample table.

- **Caption above the plot**, as on the landing: `Fig. 2a` in sans 650 ink, then the existing title as a heading, then a serif sentence in muted text (e.g. "Age at sampling, 5-year bins; unknown shown separately."). The label is a separate `aria-hidden` element in front of the heading, so the heading's accessible name ("Age", "Samples by country", …) and the e2e selectors do not change.
- **Frame:** the plot area of the map has a 1 px `--color-border` frame. Charts have no box: an x axis hairline in `--chart-axis`, ticks 4 px outward, no y axis line, and no value grid by default (`--chart-grid` only where reading values matters, e.g. the depth histogram). Bars are flat, with no rounded corners and no gradients. The bar gap is 1 px for histograms and 4 px for categories.
- **Text in charts:** tick labels in mono 10.5 px `--chart-text`; axis names in mono uppercase 10.5 px with label tracking, at the end of the axis (`AGE (YEARS)`). Value labels next to bars in mono, tabular. ECharts gets `textStyle.fontFamily = var(--font-mono)` from the tokens.
- **Legends:** under the plot, left-aligned. Categorical items are a 9 px dot (`--radius-full`) plus a sans 11 px label plus a mono count. A sequential legend is a 220×8 px ramp with mono ticks below and a mono uppercase title, copied from the landing (`.lgRamp`, `.lgTicks`). Never a vertical ECharts `visualMap` bar.
- **Footnote** under each figure where needed (serif 12 px subtle), e.g. "2 samples with unknown country are counted but not mapped."
- **Tooltips:** `--color-surface-raised` with a hairline, no shadow, square, 12 px sans, numbers in mono.
- **One ECharts theme object** built from the tokens in `components/charts/theme.ts` (P9.4). The map and every plot use it. No per-chart colour literals.

### 4. Colour for data

- **Categorical: Okabe-Ito** in the existing order (`--chart-cat-1…7`), at most 7 categories, the rest grouped as "Other". Health groups keep the mapping from the landing (`HEALTH_CATEGORIES` in `palette.ts`): healthy = sky blue, IBD/GI = orange, metabolic = reddish purple, infection = vermillion, cancer = bluish green, other = yellow. Sex: female `--chart-cat-1`, male `--chart-cat-2`. Antibiotics: yes `--chart-cat-6`, no `--chart-cat-3`. Single-series charts (histograms, samples per study, completeness) use `--chart-ink`, not a hue.
- **Unknown is always visible:** `--chart-unknown` grey **plus a diagonal hatch** (ECharts `decal`, 45°, 1 px lines every 4 px), placed last, after a gap, labelled "Unknown" with its count. The hatch separates it from ink and grey categories without relying on colour. Unknown is never removed by a filter on the plot itself, and legends always list it, even when its count is 0 ("Unknown 0").
- **Map scale: viridis, "more samples = more contrast with the ground".**
  - Dark: `--chart-map-low` `#2c728e` → `--chart-map-high` `#fde725` (viridis steps 4–9). This is the landing's ramp without its darkest step (`#3b528b`), which is under 3:1 on the plot surface.
  - Paper: `#21918c` → `#440154` (viridis steps 5–1, reversed). The yellow end is invisible on paper (1.2:1), so it is cut.
  - Log scale by default, linear on the switch. The ramp is continuous, with 5 ticks at "nice" values (1, 10, 100, 1,000 …).
- **Zero and unknown on the map:** land with zero samples in the selection is `--chart-empty`. It is not part of the scale, and the legend shows it as a swatch "0 samples". Samples with unknown country cannot be drawn. The legend shows a hatched `--chart-unknown` swatch "Unknown country: n" (also when n = 0), and the footnote repeats it.
- **Map chrome** as the landing: Natural Earth I projection (reuse `features/landing/atlas/projection.ts` through ECharts `geo.projection` `{ project, unproject }`, latitude cropped to −57…84), a 1 px frame, a 30° graticule in `--color-border-soft`, lat/lon tick labels in mono 10.5 px outside the frame, and country borders as 0.5 px `--color-bg` lines. Sea is `--color-surface`.
  - Counts are printed on sampled countries in mono 10 px, ink, with a 2 px halo in the fill's opposite (`labelColorOn`).
  - Hover: 1 px `--color-text` outline.
  - Selected countries (filter): 2 px `--color-accent` outline, plus "Selected" in the tooltip.
  - Below the map, left: the ramp legend and the zero/unknown swatches. Right: the Log/Linear switch, Reset view and "View as table", as square segmented controls like the landing's controls. The scale bar and marginal histograms of the landing are **not** reused: the dashboard map is a working control, not a hero.

### 5. The Download button

- **Place:** the sticky **export bar** at the bottom stays (it is always visible, and `export-bar` / `export-count` test ids keep their meaning). It is full width, `--layout-exportbar-height` (72 px) tall, `--color-surface` with a hairline on top.
  - Left: the selection in words, "**5,000** samples selected" (the `export-count` text is unchanged), then mono subtle "40 studies · 26 countries".
  - Right: **one primary button**, "Download" plus the count, e.g. `Download  5,000 →`. It is 48 px tall, has at least 200 px minimum width, is filled `--color-primary` with `--color-primary-contrast` text, square, and uses the landing's arrow that slides 6 px on hover/focus.
  - Accessible name: "Download 5,000 samples". It contains the visible text, as WCAG 2.5.3 requires.
- **The five old buttons move into the modal.** "Download command" moves too (as a disabled slot, #35). Nothing else in the bar competes with the button.
- **Disabled** only while data load or when 0 samples are selected (then the label reads "Nothing to download" and the button is outlined, not filled).
- **The page reserves the bar's height:** `scroll-padding-bottom: var(--layout-exportbar-height)` on `html`, and the same bottom padding on the content, so the bar never covers a focused element (WCAG 2.4.11).

### 6. The selection cue

When the selection count changes after the user changes a filter, the button says "your download changed" once, calmly:

1. The **count in the button** updates to the new number. It does not count up and does not flash.
2. **One pulse:** a 2 px ring in `--color-cue` grows from the button edge to 6 px out and fades, over `--duration-cue` (900 ms), once. The landing CTA's infinite `scan` animation is **not** reused: the cue happens once per change, never in a loop.
3. **Timing:** the cue fires on the same settled change as `SelectionAnnouncer`, after the user pauses (`ANNOUNCE_DELAY_MS`). Dragging a slider gives one cue, not one per step. It skips the count at load and does nothing when the count did not change. (Since #95 the announcer itself does speak when filters change without changing the count, saying "Filters changed; still N of M samples selected"; the cue still fires only on a real count change.) A new change during a pulse restarts it.
4. **Reduced motion:** no ring and no movement. Only the count changes.
5. **Screen readers:** no new live region. The existing polite `SelectionAnnouncer` already says "N of M samples selected", so a second announcement would be noise.
6. **Testable hook:** while the pulse runs the button has `data-cue="on"` (removed after `--duration-cue`). Under reduced motion `data-cue` is never set. The #141 e2e asserts both.

### 7. The export modal

A native `<dialog>` opened with `showModal()`. That gives the focus trap and Esc for free, and the `::backdrop` uses `--color-backdrop`. It is labelled by its title "Download selection", 880 px wide (max 100vw − 48 px), square, `--color-surface-raised`, hairline. Focus goes to the first radio; on close, focus returns to the Download button. Two columns:

- **Left, "What"** (a numbered list of fieldsets, mono labels `1 CONTENT`, `2 FORMAT`, `3 COLUMNS`):
  1. **Content:** radio buttons, "Sample IDs", "Metadata table", and "Data files (download command)". The last is disabled with "Available once S3 file locations are added (#35)"; it is the slot for #35.
  2. **Format:** for IDs, TXT (one run accession per line) or CSV (`run_accession` column); for metadata, CSV (RFC 4180, UTF-8). Each option has a one-line description in subtle text.
  3. **Columns** (metadata only):
     - presets as radios: "Table columns (11)", "All columns (41)", "Custom…". Custom opens an inline, searchable checkbox list grouped like the column picker.
     - `run_accession`, `study_accession` and `pmid` are always included and shown as checked-and-locked ("needed to credit the original studies").
     - the chosen columns are listed as mono chips, so the user sees them all.
- **Right, "Manifest"** (what you will get, `--color-surface-sunken` panel), as a definition list in mono and tabular figures:
  - Samples (rows) "5,000", Studies "40", Countries "26";
  - Columns "11";
  - Row order "Table sort: Run accession ↑" (or "Run accession" when unsorted);
  - File name, exactly as saved, e.g. `gutmap_metadata_5000_2026-12-20.csv`;
  - Size "≈ 1.3 MB" (always an estimate, see below);
  - a preview of the first 3 lines of the file in a mono block (header + 2 rows), from `getRows`;
  - the credit note in serif: "These samples come from 40 studies. Please cite the original studies (BioProject and PMID are included in the metadata)."
- **Footer:** "Cancel" (secondary, outlined) and the primary "**Download gutmap_metadata_5000_2026-12-20.csv**" (`--color-primary`). While the file is being built the button says "Preparing…" and is busy (`aria-busy`). Errors appear in a `role="alert"` line above the footer. The modal closes after the save starts.
- **Remembered choice:** the last content/format/columns choice is kept for the session. Download → Enter downloads again in two keystrokes.
- **Size estimate** (every format, always shown with "≈"): n × (Σ of each chosen column's mean UTF-8 width in the full dataset + one byte per separator) + line ends + header. For TXT IDs that is n × (mean accession width + 1).
  - The worker computes the mean widths once at load and adds them to `DatasetInfo.columns[].meanBytes`, so each estimate costs nothing per filter change.
  - The value is shown with "≈" and 2 significant figures. The e2e checks that it is within ±25 % of the real file.
- **Download** reuses `exportSelection` with the same `format`, `columns` and `sort` as today.

### 8. Accessibility (WCAG 2.2 AA)

Contrast ratios, computed with the WCAG formula (same as `contrastRatio` in `components/charts/theme.ts`):

| Pair | Dark | Paper | Needs |
| --- | --- | --- | --- |
| text on bg / surface / raised / sunken | 15.53 / 14.51 / 13.76 / 15.16 | 15.87 / 17.01 / 17.77 / 14.92 | 4.5 |
| text-muted on bg / surface / raised / sunken | 7.80 / 7.28 / 6.91 / 7.61 | 7.35 / 7.87 / 8.22 / 6.91 | 4.5 |
| text-subtle on bg / surface / raised / sunken | 5.49 / 5.13 / 4.87 / 5.36 | 5.47 / 5.86 / 6.12 / 5.14 | 4.5 |
| text-subtle on accent-soft | 4.60 | 5.15 | 4.5 |
| accent on bg / surface / raised / sunken | 7.94 / 7.42 / 7.04 / 7.76 | 6.91 / 7.41 / 7.74 / 6.50 | 4.5 |
| danger on bg / surface / raised | 8.34 / 7.79 / 7.39 | 5.87 / 6.29 / 6.57 | 4.5 |
| accent / danger on accent-soft | 6.65 / 6.98 | 6.51 / 5.53 | 4.5 |
| accent / danger on sunken | 7.76 / 8.14 | 6.50 / 5.52 | 4.5 |
| accent-contrast on accent | 7.94 | 7.74 | 4.5 |
| primary-contrast on primary / primary-hover | 15.69 / 18.88 | 17.01 / 13.02 | 4.5 |
| primary (button) on bg / surface | 15.82 / 14.79 | 15.87 / 17.01 | 3 (1.4.11) |
| border-strong (control edge) on bg / surface / raised / sunken / accent-soft | 3.99 / 3.72 / 3.53 / 3.89 / 3.33 | 3.43 / 3.67 / 3.84 / 3.22 / 3.23 | 3 |
| chart-axis on surface | 4.66 | 3.44 | 3 |
| chart-ink on surface | 9.35 | 10.10 | 3 |
| chart-unknown on surface | 5.73 | 3.34 | 3 |
| map-low / map-high on surface | 3.31 / 14.09 | 3.66 / 14.59 | 3 |
| cue ring on surface | 14.09 | 3.66 | — (decorative) |
| border (hairline) on surface | 1.29 | 1.43 | — (decorative; never a control's only edge) |

Notes:

- The landing's subtle `#7e838a` gives 4.66:1 on `#16181b` but only 4.42:1 on `#1b1d21` (modal), so the shared token is lightened to `#868a91`.
- Okabe-Ito on paper: orange (2.16), sky blue (2.21), reddish purple (2.93) and yellow (1.27) are under 3:1 against `#fbfaf6`, as they are on white today. Colour is never the only carrier: every bar has a text label and a count. On paper every categorical fill also gets a 1 px full-strength `--color-text` outline (17.01:1 against the surface), so each bar's edge is visible. A 40 % outline would only reach 2.51:1. On dark, only `#0072b2` is under 4.5 (3.43, above 3).
- Map: the lowest ramp step against `--chart-empty` is 2.57 (dark) / 2.87 (paper). This is acceptable under 1.4.11 because sampled countries also carry their printed count, the tooltip, and the "View as table" alternative, and empty land has no count.
- Unknown vs ink in charts (1.63 dark) is separated by the hatch, the position (last, after a gap) and the label.
- Other requirements: focus is a 2 px `--color-focus` outline at 2 px offset on every control. Targets are at least 24×24 px (2.5.8); the theme switch, chips' × and map controls are 32 px. The sticky bar never hides focus (2.4.11, `scroll-padding-bottom`). The modal is a labelled `<dialog>` with a focus trap, Esc and focus return. Reduced motion removes the cue and all transitions. The theme switch is a labelled group with `aria-pressed`.

### 9. Performance

- **No font downloads.** System stacks only, as the landing; Charter falls back to Georgia.
- No new dependencies. Hatches use the ECharts `decal` already in the charts chunk. The projection is the landing's ~40-line `projection.ts`; importing it into the map chunk adds < 1 kB gzip.
- CSS stays under the 13 kB gzip budget, or rises by at most 1.5 kB with a justification in the P9.2 PR. Removing card and shadow rules should offset the new figure classes.
- The inline theme script is < 300 bytes. The cue is one CSS animation on a pseudo-element, with no JS timers besides the existing debounce.
- The size estimate is O(columns) per change, computed in the main thread from `meanBytes`. No extra worker round trip, so it is always approximate ("≈").

## Consequences

- The landing and the dashboard read as one product. The dashboard opens dark like the landing, and paper is one click away for daylight, projectors and figure screenshots.
- P9.2 (#138) swaps token values, adds the _new_ tokens, the theme switch and inline script, makes `--l-*` aliases, updates `theme.test.ts`, and restyles the header, filter column, counters and section headings.
- P9.3 (#139) moves the map to Natural Earth I with frame, graticule, the per-theme ramp, zero/unknown swatches and the landing-style legend.
- P9.4 (#140) builds one ECharts theme from the tokens, adds hatched unknown, `--chart-ink` single series and figure captions.
- P9.5 (#141) and P9.6 (#142) build the export bar, the cue and the modal. `export.spec.ts` moves from bar buttons to the modal.
- Heading names stay the same ("Fig. n" is `aria-hidden`), so existing heading-based e2e selectors keep working. Button names in the export bar change on purpose.
- Users lose the automatic OS-based light theme: dark is the default until they pick Paper (stored per browser). Print styling is not part of v0.4.0. A `@media print` paper override is a follow-up.
- `palette.ts` keeps hex duplicates of the dark tokens for the canvas. A unit test guards that they stay equal.
- Changing the theme mechanism, adding web fonts or reintroducing cards needs a new ADR.

### Mock

A static prototype of this direction (not in the repo) was reviewed at 1440×900 in dark, paper, with the selection cue, and with the modal open; the paths are in the PR for #137.
