# Dashboard data contract (schema version 1)

The pipeline (`pipeline/`) produces these files; the site (`site/`) consumes them. Both sides code against this document. Changing it requires a PR that updates this file, the pandera schema and the site types together, and bumps `schema_version`.

Default location: `site/public/data/` (git-ignored, built from `data/synthetic/metadata_synthetic.csv`). On S3: `dashboard/<data-version>/` (ADR 0008).

## Files

| File | Content |
| --- | --- |
| `manifest.json` | metadata about the build; on S3 also published as `dashboard/current.json` |
| `samples.parquet` | one row per sequencing run, columns below; **snappy** compression (hyparquet cannot read zstd without an extra codec), dictionary-encoded string columns |
| `countries.json` | country lookup for the map and the grouped country filter |
| `health.json` | health-status vocabulary (label → group) |
| `columns.json` | column metadata for the table, filters and completeness bars |
| `summary.json` | headline stats for the landing page (a few kB; the landing reads it instead of `samples.parquet`) |
| `landing.json` | studies and a capped set of sample points for the landing's atlas figure (compact JSON; 25 kB gzip on the synthetic data, about 40 kB for ~97k samples) |

### `manifest.json`
```json
{
  "schema_version": 1,
  "data_version": "synthetic-2026-12-18",
  "source": "synthetic",
  "created_at": "2026-12-18T12:00:00Z",
  "row_count": 5000,
  "files": { "samples": "samples.parquet", "countries": "countries.json", "health": "health.json", "columns": "columns.json", "summary": "summary.json", "landing": "landing.json" }
}
```
`source` is `synthetic` or `real`. File paths are relative to the manifest.

On S3 (ADR 0008) each version lives under `dashboard/<data_version>/` (with its own `manifest.json`), and `dashboard/current.json` is a copy of the live version's manifest. The site, given the bucket prefix `…/dashboard/` (`VITE_DATA_URL`), reads `current.json` and resolves the file paths against `…/dashboard/<data_version>/` (URL-encoded). If the prefix has no `current.json` (HTTP 403/404) it reads `manifest.json` in the prefix instead.

Published by `python -m pipeline publish`: versioned files with `Cache-Control: public, max-age=31536000, immutable`, `current.json` with `no-cache` (written last); `data_version` matches `[A-Za-z0-9._-]+`.

## `samples.parquet` columns

Conventions:
- **cat** = categorical string. Missing → the literal string `unknown`. Never null, never empty.
- **num** = numeric, nullable. Missing or implausible → null (shown as "unknown" in the UI).
- **id/text** = free string, nullable where marked.

| Column | Type | Group | Notes |
| --- | --- | --- | --- |
| `run_accession` | id, unique, not null | identity | primary key |
| `sample_accession` | id | identity | |
| `experiment_accession` | id | identity | |
| `study_accession` | cat | identity | BioProject, e.g. `PRJEB…` |
| `dataset` | cat | identity | display name of the study, e.g. `Author_2022 (PRJ…)` |
| `cohort` | cat | identity | |
| `paper_pmid` | text, nullable | identity | integer as string, no `.0` |
| `subject_id` | text, nullable | identity | |
| `timepoint` | text, nullable | identity | |
| `pub_year` | num int16 | identity | |
| `country` | cat | geography | display name (Natural Earth naming) |
| `country_iso3` | cat | geography | ISO 3166-1 alpha-3; `unknown` if missing |
| `continent` | cat | geography | `Africa`, `Asia`, `Europe`, `North America`, `South America`, `Oceania`, `unknown` |
| `sex` | cat | host | `female`, `male`, `unknown` |
| `age_years` | num float32 | host | normalised age in years (rules in `docs/data/dictionary.md`) |
| `age_raw` | text, nullable | host | original value |
| `age_unit` | cat | host | `years`, `months`, `days`, `days_of_life`, `gestational_weeks`, `unknown` |
| `age_category` | cat | host | `newborn`, `infant`, `child`, `adolescent`, `adult`, `senior`, `unknown` (from source if present) |
| `bmi` | num float32 | host | plausible range 10–80, else null |
| `antibiotics` | cat | host | `yes`, `no`, `unknown` |
| `health_status_raw` | text, nullable | host | original value |
| `health_label` | cat | host | canonical label from `health.json` |
| `health_group` | cat | host | group from `health.json` |
| `disease_subtype` | cat | host | |
| `diet`, `smoker`, `ever_smoker`, `alcohol`, `non_westernized`, `lifestyle`, `born_method`, `feeding_practice`, `premature` | cat | host (other) | normalised to lower-case/snake_case values + `unknown` |
| `gestational_age_weeks` | num float32 | host (other) | |
| `body_site` | cat | technical | |
| `library_layout` | cat | technical | `PAIRED`, `SINGLE`, `unknown` |
| `library_strategy` | cat | technical | |
| `instrument_platform` | cat | technical | |
| `instrument_model` | cat | technical | |
| `read_count` | num int64 | technical | from `spots` (sequencing depth) |
| `base_count` | num int64 | technical | from `bases` |

Invariants (tested in the pipeline): row count equals the input row count; `run_accession` unique and not null; every cat column has no nulls or empty strings; every `country_iso3` other than `unknown` exists in `countries.json`; every `health_label` exists in `health.json`.

## Lookups

`countries.json`
```json
[{ "iso3": "SWE", "name": "Sweden", "continent": "Europe" }]
```
Contains every country present in the data (may contain more).

`health.json`
```json
{
  "groups": [{ "id": "healthy", "label": "Healthy / control" }],
  "labels": [{ "label": "healthy", "group": "healthy" }]
}
```
`groups` is ordered for display; `unknown` is always present as a group and a label.

`columns.json`
```json
[{ "name": "age_years", "label": "Age", "kind": "num", "group": "host", "unit": "years", "filter": "range", "default_visible": true }]
```
`kind`: `id` | `text` | `cat` | `num`. `filter`: `checkbox` | `multiselect` | `range` | `none`. Order = default table column order.

`summary.json` (headline stats for the landing page, derived from `samples.parquet`)
```json
{
  "schema_version": 1,
  "data_version": "synthetic-2026-12-18",
  "source": "synthetic",
  "samples": 5000,
  "studies": 40,
  "countries": 26,
  "continents": 6,
  "per_country": [{ "iso3": "DEU", "name": "Germany", "continent": "Europe", "samples": 1169, "studies": 7 }],
  "unknown_country_samples": 2
}
```
- `samples` = row count (equals `manifest.row_count`).
- `studies` = distinct `study_accession` values other than `unknown`.
- `countries`, `continents` = distinct known values (`unknown` excluded); samples without a country are counted in `unknown_country_samples`, so `sum(per_country.samples) + unknown_country_samples == samples`.
- `per_country` has one entry per known country in the data, sorted by `samples` (desc), then `iso3`; `studies` is the distinct known `study_accession` count in that country.
- `data_version` and `source` are those of the build (`publish --data-version` renames the S3 folder but does not rewrite this file).

`landing.json` (the landing's sample atlas, ADR 0011; derived from `samples.parquet`, written without indentation)
```json
{
  "schema_version": 1,
  "data_version": "synthetic-2026-12-18",
  "source": "synthetic",
  "samples": 5000,
  "bases": 44176519656900,
  "bases_unknown_samples": 20,
  "unknown_study_samples": 0,
  "health_groups": ["healthy", "population", "…", "unknown"],
  "sex_values": ["female", "male", "unknown"],
  "studies": [
    {
      "accession": "PRJSYN0001",
      "dataset": "SynthStudy01_2023 (PRJSYN0001)",
      "pmid": "99000001",
      "pub_year": 2016,
      "samples": 33,
      "bases": 397677372300,
      "health": [33, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      "countries": [["NLD", 31, [31, 0, 0, 0, 0, 0, 0, 0, 0, 0]], ["DEU", 2, [2, 0, 0, 0, 0, 0, 0, 0, 0, 0]]],
      "unknown_country_samples": 0
    }
  ],
  "points": {
    "cap": 8000,
    "count": 5000,
    "isos": ["AUS", "…", "unknown"],
    "health_labels": ["COVID-19", "…"],
    "run": ["SRRSYN0000001", "…"],
    "study": [0], "country": [0], "health": [0], "label": [0], "sex": [2], "age": [null]
  }
}
```
- `bases` = sum of known `base_count`; runs without one are counted in `bases_unknown_samples`.
- `studies`: one entry per known `study_accession`, sorted by accession. `dataset` and `pmid` are the first non-null value of the study, `pub_year` the smallest (null when no run has one). `health` counts the study's samples per `health_groups` entry (same order as `health.json` → `groups`). `countries` = `[iso3, samples, health counts]` per known country, sorted by samples (desc), then ISO3; samples with an unknown country are in `unknown_country_samples`. Samples with an `unknown` study are only counted in `unknown_study_samples`, so `sum(studies.samples) + unknown_study_samples == samples`.
- `points`: columnar, one entry per drawn sample, sorted by country, study, run. `study` indexes `studies` (`-1` for an unknown study), `country` indexes `isos` (may contain `unknown`), `health` indexes `health_groups`, `label` indexes `health_labels`, `sex` indexes `sex_values`, `age` is `age_years` rounded to 0.1 (null when unknown). With at most `cap` (8,000) rows every sample is a point (`count == samples`). Above that, points are allocated to each (study, country) pair in proportion to its size, at least one per pair, and taken in order of a CRC-32 of `run_accession`, so the same runs are chosen in every build. Every number the landing shows (counts, health bars) comes from `studies`, never from the points.
