# User guide

The gutMAP dashboard lets you browse the metadata of uniformly processed human gut metagenomes, narrow them down to the samples you need, and export that selection.

> **Data in this version:** the dashboard runs on **synthetic demo data** (5,000 fake samples with accessions `SRRSYN…` / `PRJSYN…`). The real gutMAP metadata will replace them in a later release; the dashboard works the same way.

## Landing page

The site opens on a landing page with headline numbers and an interactive sample atlas (zoom from countries to studies to single samples). Click a country or study twice, or press **Start exploring**, to open the dashboard; shared links with filters open the dashboard directly.

## Page layout

- **Counters** (top): samples, studies and countries in the current selection.
- **Filters** (left): narrow the selection. The panel shows "N of TOTAL samples".
- **World map**: samples per country for the current selection.
- **Distributions**: plots of age, BMI, sex, antibiotics, health state, samples per study, sequencing depth, and metadata completeness.
- **Samples**: a table of the selected samples.
- **Export bar** (bottom, always visible): the number of selected samples and the **Download** button.
- **Theme**: switch between **Dark** (default, like the landing page) and **Paper** (light) in the header; the choice is remembered.

The map, plots and table are laid out as numbered figures (Fig. 1 map, Fig. 2a–g distributions, Fig. 3 metadata completeness, Table 1 samples).

## Filtering

- **Within a filter, options are combined with OR; across filters with AND.** Ticking _Female_ and _Unknown_ under Sex keeps samples that are female or of unknown sex; adding an age range keeps only those that also fall in it.
- **Numbers next to options** show how many samples each option would give under all the _other_ active filters.
- **Unknown is never hidden.** Categorical filters list `Unknown` as an option. Range filters (age, BMI, sequencing depth) have an _Include unknown_ checkbox: untick it to keep only samples with a known value.
- **Age** is normalised to years (raw values in days, months or weeks are converted). **Health state** uses a controlled vocabulary grouped into categories (healthy/control, metabolic, IBD/GI, infection, cancer, …); the raw label is kept in the table and export.
- **Continent and country**: search by name; ticking a continent ticks all its countries.
- **Study**: search by name or BioProject accession. Each study links to its ENA record and, when known, its PubMed publication.
- **Chips** above the filters show every active filter; click × to remove one. **Reset all** clears everything.
- **Sharing:** the page URL holds the current filters. Copy it to share or bookmark a selection.

## Ask in plain English

Instead of ticking filters you can type a question, e.g. _"healthy women from Germany aged 30 to 50"_, then refine it: _"now only men"_, _"remove Germany"_, _"start over"_.

- Open **Ask in plain English** at the top of the filter column.
- The first time, the dashboard asks before downloading the language model (Qwen3-4B, **about 2.3 GB, once**; the browser keeps it for next visits). **Remove downloaded model** frees the space.
- **Your questions never leave your browser**: the model runs on your computer. Only the public model files are downloaded (from Hugging Face).
- The model only **sets filters**. Each answer is confirmed in one sentence describing exactly what was applied, and the counts, map and plots always come from the dashboard itself. Words it could not match are listed as "Not understood".
- **Undo** on any turn restores the filters from before it; **Start over** clears filters and conversation. The classic filters stay usable and in sync.
- Needs a browser with **WebGPU** (with 16-bit float shaders): desktop Chrome or Edge, Safari 26+, Firefox on Windows or macOS. Elsewhere the Ask panel explains why it is unavailable; everything else works as usual.
- Answers take a few seconds on a recent laptop. Follow-up questions are less reliable than single questions; check the chips.

## World map

- Colour shows the number of samples per country (darker blue = few, yellow = many in the dark theme); switch between **Log** (default) and **Linear** scale. Dark grey land means no samples; the hatched swatch counts samples with unknown country.
- **Click a country** to add it to (or remove it from) the country filter. With a country filter, only the selected countries are coloured, with the same counts as the counters; the other countries turn grey but stay clickable, and hovering one shows how many samples it would add ("Click to add · N samples").
- Hover for the count and share; scroll or pinch to zoom, drag to pan, **Reset view** to go back.
- **View as table** lists every country with its count. With a country filter, the selected countries come first, followed by the others with the samples each would add. Samples with unknown country, and countries too small to draw, are listed under the map.

## Plots

All plots follow the current selection and always show the unknown share. _Metadata completeness_ shows, for each field, how many of the selected samples have a known value — useful to check whether a variable is usable for your selection.

## Sample table

- Scroll through the whole selection; click a column header to sort (again to reverse, a third time to clear).
- **Columns** chooses which of the 41 fields are shown; your choice is remembered in the browser.
- Study accessions link to ENA and PMIDs to PubMed. **Please cite the original studies** of the samples you use.

## Export

- The **Download** button in the bottom bar shows how many samples are selected. When the selection changes it pulses once (not if your system asks for reduced motion).
- Clicking it opens **Download selection**, which shows exactly what you will get before you download:
  - **Content**: _Sample IDs_ (run accessions) or a _Metadata table_. _Data files_ (a command to fetch gutMAP outputs from S3) will come once the file locations are added.
  - **Format**: TXT or CSV for IDs, CSV for metadata.
  - **Columns**: the table's columns, all 41, or a custom pick. Run accession, study accession and PMID are always included so the original studies can be credited.
  - A **manifest**: number of samples, studies and countries, columns, row order, the file name, an estimated size and a preview of the first lines.
- Metadata rows follow the table's sort order. Unknown categorical values are written as `unknown`, unknown numbers as empty fields.
- The dialog remembers your last choice for the session; press **Download**, then **Enter**, to download again.

## Accessibility

Every control works with the keyboard; a _Skip to results_ link jumps past the filters, a screen-reader announcement reports the selection size after filter changes, each chart has a text description, and the map has a table alternative.

## Feedback

Report problems or ideas on [GitHub issues](https://github.com/Tomasz-Lab/gutmap-dashboard/issues).
