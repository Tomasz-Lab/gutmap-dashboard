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

## Layout, filters and map

One page with summary counters across the top, a filter panel on the left, a large world map at the top right, the distribution plots and a sample table below the map, and an export bar at the bottom.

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

- Choropleth of the current selection, coloured by sample count per country with a sequential colour scale and a colour bar legend. Offer a log / linear switch; log is the default because a few countries dominate.
- Countries with no samples in the current selection are plain light grey and are not part of the colour scale.
- The exact count is printed on each country that has samples.
- Hover shows country, count and share of the selection. Click toggles that country as a filter. Zoom and pan are supported.
- The map ignores the country filter itself, so users can still add countries while others are selected (selected countries get an outline).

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

### Export bar

The bar stays visible at the bottom and shows the number of selected samples.

1. **Data types:** checkboxes for taxonomy profiles, gene abundance tables and MAGs etc, each with the number of selected samples that have it and the estimated download size.
2. **Sample ID list:** download as TXT or CSV.
3. **Metadata:** download the selection as CSV.
4. **Download command:** generated for the chosen data types, with a copy button.

## Accessibility
WCAG 2.2 AA: every control is reachable and operable with the keyboard; "Skip to results" link; the map has a "View as table" alternative and lists countries too small to draw; token contrast is checked by `theme.test.ts`.

## Landing page

Added in v0.2.0 (Phase 7). Routing: ADR 0010.

- **Where:** the site root (`/gutmap-dashboard/`). The dashboard is at `?view=explore`. Shared filter links (`?v=1&…`) skip the landing and open the dashboard directly; browser back from the dashboard returns to the landing; a reload keeps the current view. No "skip intro" setting: bookmark the dashboard URL instead.
- **Content:**
  - Animated gutMAP wordmark.
  - Headline numbers from the data, never hard-coded: samples, studies and countries from `summary.json` (`docs/data/output-schema.md`), e.g. 5,000 / 40 / 26 on the synthetic data. If `summary.json` is missing (older data) the numbers are hidden, the rest of the page still works. Synthetic data are labelled as such.
  - An interactive hero map that mixes the world, the gut and the microbiome (not a plain globe), coloured from `summary.json` → `per_country`. Hovering a country shows its samples and studies; clicking it opens the dashboard filtered to that country (`?view=explore&v=1&country=ISO3`).
  - A **Start exploring** button that opens the unfiltered dashboard.
- **Desktop only:** designed for desktop widths; no dedicated mobile layout (owner decision), but it must not break on narrow screens.
- **Reduced motion:** with `prefers-reduced-motion: reduce` every animation (wordmark, counters, map, transition) is replaced by its final state; nothing auto-plays.
- **Performance:** the landing reads only `summary.json` (a few kB), never `samples.parquet`, for its own content. The dashboard data start loading in the background while the landing is shown, so the dashboard is ready (or nearly) after Start exploring.
- **Accessibility:** the numbers are real text, the map has a keyboard- and screen-reader-usable alternative (a list of countries as buttons), the CTA is a real button, and the page passes the same axe checks as the dashboard.
