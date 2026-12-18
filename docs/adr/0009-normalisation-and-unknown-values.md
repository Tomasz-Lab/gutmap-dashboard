# 0009. Normalisation and unknown-value rules

- Status: accepted
- Date: 2026-12-18

## Context

The spec requires every field to have an explicit "unknown" value, and filters and plots must never hide samples silently. The raw metadata are sparse, use free text and mix units (#9, #10, #11).

## Decision

- The pipeline never drops or reorders rows. Row count in equals row count out (tested).
- Categorical columns use the literal `unknown` for missing or unrecognised values, never null or empty. Numeric columns use null for missing or implausible values (BMI 10–80, age 0–120 years, gestational age 0–50 weeks). The UI shows null as "unknown".
- Original values are kept next to normalised ones where information could be lost (`age_raw`, `age_unit`, `health_status_raw`).
- Controlled vocabularies (countries and aliases, health status) live as CSV files in `pipeline/src/pipeline/vocab/`. Values not in the vocabulary **fail the pipeline** with a list of the unmapped values, so new data are never silently mis-grouped. The fix is a vocabulary change in a PR, never an edit of the input.
- Health groups (owner-approved): healthy, population, metabolic, gi_ibd, infection, cancer, neurological, infant_preterm, other_disease, unknown. Population-based cohorts are not counted as healthy.
- The detailed rules per column are in `docs/data/dictionary.md`. Vocabulary decisions are in `docs/data/health-vocabulary.md`.

## Consequences

- Loading new real data will first fail on labels and countries that are not mapped yet. That is intended: someone has to map them consciously.
- The owner allows committing vocabularies (label lists) to the repo; sample rows stay out of git (ADR 0008).
