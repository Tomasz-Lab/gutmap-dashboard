# gutMAP dashboard: initial specification

## Purpose and scope

The dashboard shows which gutMAP samples and metadata exist, lets users filter them, and ends in a sample ID list plus a ready-to-run download command for the data types they choose (ie taxonomic profiles and/or gene profiles and/or ...).

- **Users:** researchers who want a subset of the ~100,000 uniformly processed human gut metagenomes (e.g. healthy adults from Europe with no recent antibiotics).
- **Main flow:** set filters on the left, watch the map and plots update on the right, then export the selection.

The data behind each sample are the gutMAP outputs: taxonomic profiles (Sylph, GTDB r226), gene abundance tables (Bakta annotation, CD-HIT catalog, TPM) and filtered MAGs (MetaBAT2, CheckM, GTDB-Tk).

## Data inputs

The dashboard needs one metadata table with one row per sample, loaded once as a static file (about 100,000 rows; Parquet or compressed JSON is enough, no live database needed for v1).

| Column group | Fields | Used for |
| --- | --- | --- |
| Identity | sample ID (run accession), study / BioProject | export, study filter |
| Host | age, sex, BMI, health state, antibiotics use | filters, plots |
| Geography | country, continent | filters, map |
| Technical | sequencing depth (read count; to be sent later if currently not available) | filters, plots |
| Files | path or key on S3 per data type, file size | download command, size estimate |

All metadata fields are incomplete for many samples. Every field therefore needs an explicit "unknown" value, and filters and plots must show it instead of silently dropping those samples.

## Look & feel

Added in v0.4.0 (Phase 9). Design decisions and the token table: ADR 0014.

- **One look with the landing:** the dashboard is styled as a set of scientific figures on a calm ground. It uses the landing's graphite ground, single off-white ink, 1 px hairlines instead of cards and shadows, square corners, a serif for prose and captions, mono uppercase labels, and colour only for data. All colours, type sizes and spacing come from the shared tokens in `site/src/styles/tokens.css`; the landing's variables are aliases of them.
- **Themes:** **Dark** (default, the same palette as the landing) and **Paper** (the same design as a printed figure: warm off-white, ink lines and text). A two-option switch in the header picks the theme; the browser remembers it. The OS colour-scheme setting does not change the theme. The landing is always dark.
- **Header:** the gutMAP wordmark (as on the landing) with the label `DASHBOARD`; on the right a mono label with the data source and version, the theme switch, Docs and GitHub.
- **Counters:** samples ("of N" when filtered), studies and countries as a row of hairline cells, with a mono label and a large light-weight number, as on the landing.
- **Filter column:** no card; a hairline separates it from the results. Each filter has a mono uppercase label and a hairline above it; counts are mono and right-aligned; active filters are square chips.
- **Figures:** every visual is numbered and captioned like a paper figure. Fig. 1 is the map, Fig. 2a–g the distribution plots, Fig. 3 metadata completeness, and Table 1 the sample table. Each caption has the figure label, the existing title (the heading text does not change), and one serif sentence saying what is shown. Charts have a hairline x axis with outward ticks, mono tick labels, axis names in mono capitals, no y axis line and no grid by default. Bars are flat. Legends sit under the plot, and footnotes are serif.
- **Data colours:** single-series plots use one ink colour (`--chart-ink`). Categories use Okabe-Ito (at most 7, then "Other"), with health groups in the same colours as on the landing. **Unknown** is always shown: grey with a diagonal hatch, last, labelled, with its count, also when the count is 0. Counts use viridis (see World map).
- **Motion:** none, apart from short hover/open transitions and the selection cue on the Download button (see Export). `prefers-reduced-motion` removes both.
- **Fonts:** system fonts only (no font downloads), as on the landing.

## Layout, filters and map

One page with summary counters across the top, a filter panel on the left, a large world map at the top right, the distribution plots and a sample table below the map, and an export bar at the bottom with the Download button. The look is described in "Look & feel".

The summary counters show, for the current selection, the number of samples, studies and countries.

### Filter panel

Filters combine with AND across fields and OR within a field. Each option shows how many samples it would give under the other active filters. A live counter at the top reads "N of 100,000 samples", active filters appear as removable chips, and "Reset all" clears everything.

| Filter | Widget | Notes |
| --- | --- | --- |
| Age | range slider | tick box "include unknown" |
| Sex | checkboxes | female, male, unknown |
| BMI | range slider | tick box "include unknown" |
| Continent, then country | grouped multi-select with search | selecting on the map does the same |
| Health state | searchable multi-select | grouped (e.g. healthy, disease categories); needs a controlled vocabulary |
| Antibiotics | checkboxes | yes, no, unknown |
| Study (BioProject) | searchable multi-select | each study links to its source accession and publication, so original authors get credit |
| Sequencing depth | range slider | minimum read count; only if the data exist |
| MAGs per sample | range slider | number of MAGs |
| Data available | checkboxes | taxonomy, genes, MAGs |

### World map

**Fig. 1, "Samples by country".** The figure style follows ADR 0014, section 4.

- **Encoding:** a choropleth of the current selection, coloured by sample count per country with a continuous viridis scale. There is a log / linear switch; log is the default because a few countries dominate.
- **Colour direction:** more samples always means more contrast with the ground.
  - Dark: viridis from `#2c728e` (fewest) to `#fde725` (most).
  - Paper: viridis from `#21918c` (fewest) to `#440154` (most).
- **Zero and unknown:**
  - Countries with no samples in the current selection are plain grey (`--chart-empty`) and are not part of the colour scale. The legend shows a "0 samples" swatch.
  - Samples with unknown country cannot be drawn. The legend shows a hatched grey swatch "Unknown country: n" (also when n is 0), and the footnote repeats it.
- **Chrome as on the landing:**
  - Natural Earth I projection, latitudes −57° to 84°, with a 1 px frame around the plot and a 30° graticule.
  - Lat/lon tick labels in mono outside the frame; thin borders between countries.
  - Below the map on the left, a horizontal ramp legend (title `SAMPLES PER COUNTRY (LOG)`, mono ticks at 1, 10, 100, 1,000 …).
  - Below the map on the right, square controls: Log / Linear, Reset view, and View as table.
- **Labels:** the exact count is printed on each country that has samples, in mono, with a halo for legibility.
- **Hover and click:** hover outlines the country and shows a tooltip with country, count and share of the selection. Click toggles that country as a filter. Zoom and pan are supported.
- **Country filter** (owner feedback, #159):
  - Without a country filter, every country is coloured by its count under the other filters.
  - With one, only the selected countries are coloured and labelled. Their counts are under all filters, so they match the counters, and the legend ramp spans only them. They get a 2 px accent outline, and the tooltip shows count and share of the selection plus "Selected".
  - Every other country is drawn as plain "no samples" land without a label, but stays hoverable and clickable. Its tooltip says what it would add under the other filters: "Click to add · N samples".
  - The footnote starts with "Showing the selected countries; click another country to add it." The unknown-country swatch counts the selection (0 unless the data say otherwise), and the "not drawn at this map scale" note lists only selected countries.
  - **View as table** follows the same rule: the selected countries first, with count and share, then a "Not selected · samples each would add" group with each other country's count and no share (those samples are not in the selection).

## Plots and export

### Plots below the map

All plots show the current selection and update with every filter change. Missing values appear as a separate "unknown" bar or segment and are not hidden.

| Plot | Type | Notes |
| --- | --- | --- |
| Age | histogram | 5-year bins; option to split by sex |
| BMI | histogram | reference lines at 18.5, 25 and 30 |
| Health state | horizontal bar chart | top 15 plus "other", with counts |
| Sex | single stacked bar or donut | with counts |
| Sequencing depth | histogram, log x axis | only if the data exist |
| Antibiotics | stacked bar | yes, no, unknown |
| Samples per study | horizontal bar chart | top 15 plus "other" |

Clicking a bar (or brushing a histogram) should set the matching filter, so plots double as filters.

### Metadata completeness

A small bar per metadata field shows how many selected samples have a known value and how many are unknown, so users see how complete the data are before they filter on a field.

### Sample table

Below the plots, a table lists the selected samples with sorting, paging and a column picker. It previews exactly what the metadata export will contain. All possible columns should be available here.

### Export

Redesigned in v0.4.0 (Phase 9; ADR 0014, sections 5–7). Exporting is the main goal of the dashboard, so it has one prominent entry point.

**Export bar.** It stays visible at the bottom of the page (72 px tall, with a hairline on top).

- **Left:** "**N** samples selected", then a mono line "S studies · C countries".
- **Right:** one primary **Download** button carrying the count (e.g. `Download 5,000 →`).
  - It is filled with the theme's primary colour (paper on dark, ink on paper), at least 48 px tall.
  - Its accessible name is "Download N samples", which contains the visible text.
  - It is disabled while data load and when 0 samples are selected. With 0 samples it reads "Nothing to download" and is outlined.
- No other export controls are in the bar. The page keeps bottom padding and `scroll-padding-bottom` equal to the bar's height, so the bar never hides a focused element.

**Selection cue.** When the selection count changes after a filter change, the button tells the user calmly that the download has changed.

- The count in the button updates to the new number, with no count-up animation.
- The button shows **one** pulse: a ring in the cue colour grows a few pixels out and fades over 900 ms, once. It never loops and never flashes.
- **When it fires:**
  - on the same settled change that the selection announcer uses (after the user pauses, so dragging a slider gives one cue);
  - not when the page loads;
  - not when the count is unchanged;
  - a new change during a pulse restarts it.
- **Reduced motion:** no pulse, only the new count.
- **Screen readers:** the existing polite announcer ("N of M samples selected") already covers it; no second announcement.
- **Test hook:** while the pulse runs, the button has `data-cue="on"`.

**Download modal.** The Download button opens a modal dialog titled "Download selection".

- **Dialog behaviour:** native `<dialog>`; focus is trapped inside; Esc and Cancel close it; on close, focus returns to the Download button.
- **Left column, what to download:**
  1. **Content:** Sample IDs, Metadata table, or Data files (download command). Data files is disabled with "Available once S3 file locations are added (#35)"; it is the slot for the future download command, which will add the data-type checkboxes (taxonomy profiles, gene abundance tables, MAGs; each with the number of selected samples that have it and the estimated download size) and the command with a copy button.
  2. **Format:**
     - Sample IDs: TXT (one run accession per line) or CSV (`run_accession` column).
     - Metadata: CSV (RFC 4180, UTF-8).
  3. **Columns** (metadata only): presets "Table columns (n)" (the columns visible in the table), "All columns (n)", or "Custom…" (an inline, searchable checkbox list grouped like the column picker).
     - Run accession, study (BioProject) and PMID are always included and shown locked, so the original studies are credited.
     - The chosen columns are listed.
- **Right column, a manifest of exactly what will be saved:**
  - the number of samples (rows), studies and countries;
  - the number of columns;
  - the row order (the table's current sort, or run accession);
  - the exact file name (`gutmap_{samples|metadata}_{N}_{YYYY-MM-DD}.{txt|csv}`);
  - the estimated size (from mean column widths, always shown with "≈");
  - a three-line preview of the file;
  - the credit note: "These samples come from S studies. Please cite the original studies (BioProject and PMID are included in the metadata)."
- **Footer:** Cancel, and the primary button "Download ‹file name›".
  - While the file is built, the button says "Preparing…" and is marked busy.
  - Errors show in an alert line.
  - The modal closes once the save starts.
- **Remembered choice:** the modal keeps the last choice for the session, so a repeat download is Download → Enter.
- **Built in the worker:** files are built in the worker (`exportSelection`), the same as before.

## Accessibility
WCAG 2.2 AA: every control is reachable and operable with the keyboard; "Skip to results" link; the map has a "View as table" alternative and lists countries too small to draw; token contrast is checked by `theme.test.ts` in both themes (Dark and Paper; ratios listed in ADR 0014). The sticky export bar never covers the focused element; the download modal traps focus and returns it on close; targets are at least 24×24 px; motion (the selection cue) is removed under reduced motion. A filter change is announced even when the count stays the same ("Filters changed; still N of M samples selected"). Controls covered by the loading status are inert until the data are in. `e2e/axe.spec.ts` runs axe-core (WCAG 2.2 A/AA) on the landing, both themes, the Download modal and the Ask panel.

## Landing page

Added in v0.2.0 (Phase 7). Routing: ADR 0010.

- **Where:** the site root (`/gutmap-dashboard/`). The dashboard is at `?view=explore`. Shared filter links (`?v=1&…`) skip the landing and open the dashboard directly; browser back from the dashboard returns to the landing; a reload keeps the current view. No "skip intro" setting: bookmark the dashboard URL instead.
- **Content** (design: ADR 0011, "sample atlas"; dark only):
  - Left column: the eyebrow "Human gut metagenome atlas", the gutMAP wordmark revealed by a wipe, a short serif explanation, four counters, **Start exploring**, and a plain-text note when the data are synthetic.
  - Counters, never hard-coded: samples, countries and studies from `summary.json`, bases sequenced (Tbp) from `landing.json` (`docs/data/output-schema.md`), e.g. 5,000 / 26 / 40 / 44.2 on the synthetic data. They count up in sync with the map's intro and end on the exact values; screen readers get the final values. If `summary.json` is missing (older data) the counters are hidden and the rest of the page still works; without `landing.json` there is no bases counter and no figure.
  - Right: **"Fig. 1"**, an interactive map of the samples drawn as microbe cells (density and viridis colour = samples per country), with frame, graticule, lat/lon ticks, scale bar, marginal histograms, legend and a level indicator. Semantic zoom: Countries → Studies (one colony per study and country, labelled with BioProject accession and n) → Samples (one cell per sample, coloured by health status, hover card with run, study, country, health, sex, age). Drag to pan; wheel, pinch, double-click or +/− to zoom; Reset; a "Go to country" select.
  - Intro "the atlas grows" (~5 s): the graticule and coastlines draw in, then the studies are added in order of publication year with a cumulative chart. Skippable with the Skip intro button, a click, the wheel or a key.
  - Hovering a country or colony shows its samples and studies. The first click on a country or colony zooms to it and opens an inspector (samples, studies, health composition, largest studies or study details); a second click, Enter, or the inspector's button opens the dashboard filtered to that country (`?view=explore&v=1&country=ISO3`) or study (`&study=ACCESSION`).
  - **Start exploring** opens the unfiltered dashboard; on hover and keyboard focus the button fills, the arrow slides and the map thins out unsampled land.
  - Below: **"Table 1"**, every sampled country as a button with its samples and studies; one click opens the dashboard filtered to it.
- **Desktop only:** designed for desktop widths; no dedicated mobile layout (owner decision), but it must not break on narrow screens: below 960 px the column and figure stack, below 760 px the figure is hidden and Table 1 remains.
- **Reduced motion:** with `prefers-reduced-motion: reduce` every animation (wordmark, counters, map, transition) is replaced by its final state; nothing auto-plays.
- **Performance:** for its own content the landing reads only `summary.json` (a few kB), `landing.json` (≲ 150 kB gzip even for the real data) and the country geometry shared with the dashboard map, never `samples.parquet`. The map's frame loop pauses when the tab is hidden or the figure is off-screen. The dashboard data start loading in the background while the landing is shown, so the dashboard is ready (or nearly) after Start exploring.
- **Accessibility:** the numbers are real text, the map is focusable and works with the keyboard (arrows, +/−, 0, Enter, Escape) and has a screen-reader-usable alternative (the Go to country select and Table 1, a list of countries as buttons), the CTA is a real button, and the page passes the same axe checks as the dashboard.

## Ask mode

Planned for v0.3.0 (Phase 8). Users type what they want in English ("women from Germany over 60") and a small open-source language model **running in the browser** sets the filters. Owner decisions (2026-12-20): the model only sets filters and confirms in one sentence; follow-up questions refine the selection; questions are in English; every number on screen is computed by the dashboard, never by the model. UX decisions below were delegated by the owner to the orchestrator; the owner may revise them.

- **Entry point:** an **Ask** button at the top of the filter column (inside the filter drawer on narrow screens). It expands an Ask panel above the filters, which stay visible below it and keep working: Ask and the sidebar edit the same filters, so chips, counters, map, plots, table and the URL update the same way whichever is used. Collapsing the panel keeps the conversation. The panel's code is a lazy chunk that is downloaded only when Ask is opened. Until a real model is available (#115) the button is hidden in production.
- **Consent before download:** opening the panel downloads nothing. It first says what will happen: the model's size (e.g. "about 1 GB"), that it runs entirely in this browser, that questions never leave the browser, and that the browser caches the model so later visits skip the download. **Download model** starts the download; a progress bar shows the bytes loaded, and **Cancel** stops it and returns to this screen. When the model is already cached, opening the panel loads it from the cache without asking again.
- **Asking:** a single-line text box ("Ask about samples…") with an **Ask** button; Enter sends. While the model is thinking the button turns into **Stop**, which cancels the request. 3–4 example questions are shown as clickable chips (e.g. "Women from Germany over 60", "Crohn's disease or ulcerative colitis", "Healthy adults in Asia", "Not on antibiotics"); clicking one sends it.
- **Conversation:** a short history of the questions in this session, each with its one-sentence confirmation. The confirmation is generated by the dashboard from the operations that were applied (e.g. "Set Sex to Female, set Country to Germany and set Age to ≥ 60 (unknown excluded)."), never the model's own wording, so it is always true. Follow-ups refine the current filters ("now only men", "remove Germany", "same but older than 60"); the model sees the last 6 questions with its answers, and always the filters as they are now, including changes made by hand in the sidebar between questions.
- **What changed:** the latest confirmation names every field that changed, and the chips, counters, map and plots update at once. Highlighting the chips that the last answer changed is a planned follow-up (it needs a change in the filter chips).
- **Unknown values:** a range set by Ask leaves out samples whose value is unknown ("older than 60" means a known age above 60); the confirmation says "unknown excluded". Asking for it ("including unknown age") keeps them. Categorical "except X" keeps unknown, as in the sidebar.
- **Undo and Start over:** every question in the history has an **Undo** button. Undo restores the filters exactly as they were just before that question and removes that question and any later ones from the conversation; it also undoes manual filter changes made after that question. **Start over** cancels a pending question, clears all filters and empties the conversation.
- **Ambiguity and errors:** Ask never asks back. It applies the part of the answer that is valid and says quietly, below the confirmation, what was not understood (e.g. "Not understood: “Atlantis” is not a country in the data."). When nothing could be applied it says "No filter changes" with a hint to name a country, health state, age, sex, BMI, antibiotics, study or sequencing depth. Questions that are not about filtering (e.g. "how many samples are there?") change nothing; the counters already answer them. If the model fails, the panel shows the error and a **Try again** button; the filters are not touched.
- **Unsupported browsers and failures:** Ask needs WebGPU with 16-bit shaders (`shader-f16`) and enough memory. Before anything is downloaded, the panel checks for WebGPU, a graphics adapter, `shader-f16` and, where the browser reports it, at least 4 GB of device memory (#118). If a check fails, the panel opens in a disabled state that says which one, names browsers that work (desktop Chrome or Edge 113+, Safari 26+, Firefox 141+ on Windows and 145+ on Apple silicon Macs), says the filters work as usual, and offers **Check again** and **Use the filters instead** (moves focus to the first filter). If loading fails (network, out of graphics memory, a lost device), the panel says why in plain words and offers **Try again** and **Use the filters instead**. There is no slower CPU fallback (ADR 0012). Ask never blocks or slows the normal dashboard.
- **Remove downloaded model:** once the model is loaded, a quiet **Remove downloaded model (size)** button deletes it from the browser cache and returns to the consent screen.
- **Accessibility:** everything works with the keyboard only (Tab order: Ask toggle, question box, Ask/Stop, example chips, history with Undo buttons, Start over), with visible focus. The toggle has `aria-expanded`. Each confirmation (and what was not understood) is read out by screen readers through a polite live region, like the selection counter; download progress is a `progressbar` and "Model ready" is announced. After Undo or Start over, focus returns to the question box. Light and dark themes use the dashboard tokens.
- **Privacy:** questions, answers and the model stay in the browser; nothing is sent to a server, and nothing is stored apart from the model files in the browser cache. The panel says this in one line: "Runs in your browser: your questions never leave this device."
- **Testing hook:** `?askModel=fake` (with `?view=explore`) shows Ask with a small rule-based fake model instead of the real one, in any build, so tests and demos do not need a download or WebGPU. `fake-unsupported` and `fake-error` show those states.
