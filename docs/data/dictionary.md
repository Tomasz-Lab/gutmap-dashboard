# Data dictionary

How each column of `samples.parquet` is derived from the raw metadata. The column list and types are fixed in [output-schema.md](output-schema.md); this file documents the rules. Rules are also summarised in ADR 0009.

### Conventions
- **cat**: whitespace stripped; missing, empty or unrecognised → the literal `unknown`. Never null or empty.
- **num**: missing, unparseable or implausible → null (shown as "unknown" in the UI). Numbers are parsed via float, so `"2016.0"` and `"1040584.0"` work.
- **text/id**: whitespace stripped; empty → null.
- The pipeline never drops rows. Output order equals input order.
- `summarise_normalisation` counts, per column, the values that were present in the input but became `unknown` (cat) or null (num / `paper_pmid`).

### Identity
| Column | Source | Rule |
| --- | --- | --- |
| `run_accession` | `run_accession` | stripped; must be non-null and unique (raw schema check) |
| `sample_accession`, `experiment_accession` | same | text, empty → null |
| `study_accession`, `dataset`, `cohort` | same | cat, original casing kept |
| `paper_pmid` | `paper_pmid` | trailing `.0` removed (`37435755.0` → `37435755`); not all digits → null |
| `subject_id`, `timepoint` | same | text, empty → null |
| `pub_year` | `pub_year` | int16, nullable |

### Host
| Column | Source | Rule |
| --- | --- | --- |
| `sex` | `sex` | case-insensitive `female`/`f` → `female`, `male`/`m` → `male`, else `unknown` |
| `age_raw` | `age` | the original string (stripped), null if empty |
| `age_unit` | `age_units` | case-insensitive, singular or plural: `years`, `months`, `days`, `days_of_life`, `gestational_weeks`; anything else or missing → `unknown` |
| `age_years` | `age` + `age_units` | float32. years: as is; months: /12; days and days_of_life: /365.25; gestational_weeks: 0.0 (sampled at or around birth; the raw value is kept in `age_raw`); no unit: treated as years; unrecognised unit: null. Values outside 0–120 years (after conversion) → null |
| `age_category` | `age_category` | the source value (lower-case) if it is one of `newborn`, `infant`, `child`, `adolescent`, `adult`, `senior`; otherwise derived from `age_years`: < 28 days `newborn`, < 1 y `infant`, < 13 `child`, < 18 `adolescent`, < 65 `adult`, else `senior`; no age → `unknown` |
| `bmi` | `bmi` | float32; plausible 10–80 inclusive, else null |
| `antibiotics`, `smoker`, `ever_smoker`, `alcohol`, `non_westernized`, `premature` | same | case-insensitive `yes`/`y`/`true`/`1` → `yes`, `no`/`n`/`false`/`0` → `no`, else `unknown` |
| `diet`, `lifestyle`, `born_method`, `feeding_practice` | same | lower-case snake_case: runs of non-alphanumerics → `_`, e.g. `Hunter-gatherer` → `hunter_gatherer`; nothing left → `unknown` |
| `disease_subtype` | same | cat, original casing kept (acronyms such as `UC`, `CD`) |
| `gestational_age_weeks` | `gestational_age` | float32; plausible 0–50, else null |

### Technical
| Column | Source | Rule |
| --- | --- | --- |
| `body_site` | same | cat, original casing kept |
| `library_layout` | same | upper-cased; `PAIRED`, `SINGLE`, else `unknown` |
| `library_strategy` | same | cat, original casing kept (SRA vocabulary, e.g. `WGS`) |
| `instrument_platform`, `instrument_model` | same | cat, original casing kept |
| `read_count` | `spots` | int64, nullable; negative → null |
| `base_count` | `bases` | int64, nullable; negative → null |

### Geography
**Country (`country`, `country_iso3`, `continent`).** The raw `country` value is matched (case-, accent- and whitespace-insensitive) against a generic world vocabulary in `pipeline/src/pipeline/vocab/countries.csv` (all ISO 3166-1 countries plus Kosovo) and the alias table `vocab/country_aliases.csv`. Matches use the display name, ISO short/official/common names, ISO2/ISO3 codes and aliases.
- `country`: display name, Natural Earth admin-0 naming (e.g. `United States of America`, `South Korea`).
- `country_iso3`: ISO 3166-1 alpha-3 (`XKX` for Kosovo); the map joins on it.
- `continent`: `Africa`, `Asia`, `Europe`, `North America`, `South America`, `Oceania` (Antarctica counted as Oceania).
- Empty or missing → `unknown` in all three columns.
- A non-empty value that matches nothing fails the pipeline with a list of the unmapped values; fix it by adding a row to `country_aliases.csv` (never by editing the input).

### Health status
See [health-vocabulary.md](health-vocabulary.md) (owner-approved 2026-12-18). `health_status_raw` keeps the original value (null if empty); `health_label` and `health_group` come from `pipeline/src/pipeline/vocab/health.csv`, matched case-insensitively with whitespace collapsed. Empty → `unknown`/`unknown`. Unmapped values fail the pipeline; add them to the vocabulary (the owner allows committing the list of real labels, without any sample rows).

## Data report
`uv run python -m pipeline report [--input PATH] [--out FILE]` writes `data/processed/report.md` (git-ignored; never commit a report built from real data).
- *Fill rate*: per column, rows with a known value vs `unknown` (cat) / null (num, text, id).
- *Top values*: the 10 most frequent values per categorical column, the rest as "other".
- *Numeric columns*: known count, min, median, mean, max after normalisation.
- *Normalisation warnings*: raw values that were lost (unrecognised categorical → `unknown`, unparseable or implausible numbers → null). A high count means a mapping rule is missing; fix it in code + tests + this file.
