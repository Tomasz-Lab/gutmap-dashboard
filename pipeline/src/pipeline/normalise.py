"""Normalise the core (non-geography, non-health) metadata fields.

Pure functions over polars frames. :func:`normalise_core` returns one row per input row,
in the same order, with the identity, host and technical columns of the data contract
(``docs/data/output-schema.md``). Country / continent and health columns are produced
elsewhere and composed later.

Conventions (contract):
- cat columns: stripped, never null or empty; missing or unrecognised → ``"unknown"``.
- num columns: nullable; missing, unparseable or implausible → null.
- text/id columns: stripped, empty → null.
"""

from collections.abc import Mapping
from dataclasses import dataclass, field

import polars as pl

UNKNOWN = "unknown"

SEX_VALUES = ("female", "male", UNKNOWN)
YES_NO_VALUES = ("yes", "no", UNKNOWN)
LIBRARY_LAYOUT_VALUES = ("PAIRED", "SINGLE", UNKNOWN)
AGE_UNIT_VALUES = ("years", "months", "days", "days_of_life", "gestational_weeks", UNKNOWN)
AGE_CATEGORY_VALUES = ("newborn", "infant", "child", "adolescent", "adult", "senior", UNKNOWN)

AGE_MIN_YEARS = 0.0
AGE_MAX_YEARS = 120.0
BMI_MIN = 10.0
BMI_MAX = 80.0
DAYS_PER_YEAR = 365.25
NEWBORN_MAX_YEARS = 28 / DAYS_PER_YEAR

# Yes/no host fields: raw column name == output column name.
YES_NO_COLUMNS = ("antibiotics", "smoker", "ever_smoker", "alcohol", "non_westernized", "premature")
# Free categorical host fields normalised to lower-case snake_case.
SNAKE_CASE_COLUMNS = ("diet", "lifestyle", "born_method", "feeding_practice")
# Categorical fields that keep their original casing (only stripped).
VERBATIM_CAT_COLUMNS = (
    "study_accession",
    "dataset",
    "cohort",
    "disease_subtype",
    "body_site",
    "library_strategy",
    "instrument_platform",
    "instrument_model",
)
TEXT_COLUMNS = ("sample_accession", "experiment_accession", "subject_id", "timepoint")

OUTPUT_COLUMNS: tuple[str, ...] = (
    # identity
    "run_accession",
    "sample_accession",
    "experiment_accession",
    "study_accession",
    "dataset",
    "cohort",
    "paper_pmid",
    "subject_id",
    "timepoint",
    "pub_year",
    # host
    "sex",
    "age_years",
    "age_raw",
    "age_unit",
    "age_category",
    "bmi",
    "antibiotics",
    "disease_subtype",
    "diet",
    "smoker",
    "ever_smoker",
    "alcohol",
    "non_westernized",
    "lifestyle",
    "born_method",
    "feeding_practice",
    "premature",
    "gestational_age_weeks",
    # technical
    "body_site",
    "library_layout",
    "library_strategy",
    "instrument_platform",
    "instrument_model",
    "read_count",
    "base_count",
)

CAT_COLUMNS: tuple[str, ...] = (
    "study_accession",
    "dataset",
    "cohort",
    "sex",
    "age_unit",
    "age_category",
    "antibiotics",
    "disease_subtype",
    "diet",
    "smoker",
    "ever_smoker",
    "alcohol",
    "non_westernized",
    "lifestyle",
    "born_method",
    "feeding_practice",
    "premature",
    "body_site",
    "library_layout",
    "library_strategy",
    "instrument_platform",
    "instrument_model",
)

# Numeric output column -> raw source column.
NUM_SOURCES: Mapping[str, str] = {
    "pub_year": "pub_year",
    "age_years": "age",
    "bmi": "bmi",
    "gestational_age_weeks": "gestational_age",
    "read_count": "spots",
    "base_count": "bases",
}

_SEX_MAP = {"f": "female", "female": "female", "m": "male", "male": "male"}
_YES_NO_MAP = {
    "yes": "yes",
    "y": "yes",
    "true": "yes",
    "1": "yes",
    "no": "no",
    "n": "no",
    "false": "no",
    "0": "no",
}
_AGE_UNIT_MAP = {
    "year": "years",
    "years": "years",
    "month": "months",
    "months": "months",
    "day": "days",
    "days": "days",
    "days_of_life": "days_of_life",
    "gestational_week": "gestational_weeks",
    "gestational_weeks": "gestational_weeks",
}


def _clean(col: str) -> pl.Expr:
    """Strip whitespace; empty string → null."""
    s = pl.col(col).str.strip_chars()
    return pl.when(s == "").then(None).otherwise(s)


def _snake(expr: pl.Expr) -> pl.Expr:
    """Lower-case, runs of non-alphanumerics → ``_``, trim ``_``."""
    return expr.str.to_lowercase().str.replace_all(r"[^a-z0-9]+", "_").str.strip_chars("_")


def _closed_set(col: str, mapping: Mapping[str, str]) -> pl.Expr:
    """Map a cleaned, snake-cased value through ``mapping``; anything else → unknown."""
    return _snake(_clean(col)).replace_strict(mapping, default=UNKNOWN, return_dtype=pl.Utf8)


def _number(col: str) -> pl.Expr:
    """Parse a string column as Float64; unparseable → null."""
    return _clean(col).cast(pl.Float64, strict=False)


def _age_years() -> pl.Expr:
    value = _number("age")
    unit = _clean("age_units")
    unit_norm = _closed_set("age_units", _AGE_UNIT_MAP)
    years = (
        pl.when(unit.is_null())
        .then(value)  # numeric value without a unit: assume years
        .when(unit_norm == "years")
        .then(value)
        .when(unit_norm == "months")
        .then(value / 12)
        .when(unit_norm.is_in(["days", "days_of_life"]))
        .then(value / DAYS_PER_YEAR)
        .when(unit_norm == "gestational_weeks")
        .then(pl.when(value.is_not_null()).then(pl.lit(0.0)))  # sampled at / around birth
        .otherwise(None)
    )
    plausible = years.is_between(AGE_MIN_YEARS, AGE_MAX_YEARS, closed="both")
    return pl.when(plausible).then(years).otherwise(None).cast(pl.Float32)


def _age_category() -> pl.Expr:
    source = pl.col("_age_category_src")
    age = pl.col("age_years")
    derived = (
        pl.when(age.is_null())
        .then(pl.lit(UNKNOWN))
        .when(age < NEWBORN_MAX_YEARS)
        .then(pl.lit("newborn"))
        .when(age < 1)
        .then(pl.lit("infant"))
        .when(age < 13)
        .then(pl.lit("child"))
        .when(age < 18)
        .then(pl.lit("adolescent"))
        .when(age < 65)
        .then(pl.lit("adult"))
        .otherwise(pl.lit("senior"))
    )
    valid_source = source.is_in(AGE_CATEGORY_VALUES) & (source != UNKNOWN)
    return pl.when(valid_source).then(source).otherwise(derived)


def _in_range(col: str, low: float, high: float) -> pl.Expr:
    v = _number(col)
    return pl.when(v.is_between(low, high, closed="both")).then(v).otherwise(None)


def _non_negative_int(col: str) -> pl.Expr:
    v = _number(col)
    return pl.when(v >= 0).then(v).otherwise(None).cast(pl.Int64)


def normalise_core(raw: pl.DataFrame) -> pl.DataFrame:
    """Normalise identity, host and technical fields of a raw (all-Utf8) frame.

    Returns one row per input row in the same order, with exactly
    :data:`OUTPUT_COLUMNS`. Never drops rows.
    """
    pmid = _clean("paper_pmid").str.replace(r"\.0+$", "")
    stage1 = raw.select(
        _clean("run_accession").alias("run_accession"),
        *(_clean(c).alias(c) for c in TEXT_COLUMNS),
        *(_clean(c).fill_null(UNKNOWN).alias(c) for c in VERBATIM_CAT_COLUMNS),
        pl.when(pmid.str.contains(r"^\d+$")).then(pmid).otherwise(None).alias("paper_pmid"),
        _number("pub_year").cast(pl.Int16, strict=False).alias("pub_year"),
        _closed_set("sex", _SEX_MAP).alias("sex"),
        _age_years().alias("age_years"),
        _clean("age").alias("age_raw"),
        _closed_set("age_units", _AGE_UNIT_MAP).alias("age_unit"),
        _snake(_clean("age_category")).alias("_age_category_src"),
        _in_range("bmi", BMI_MIN, BMI_MAX).cast(pl.Float32).alias("bmi"),
        *(_closed_set(c, _YES_NO_MAP).alias(c) for c in YES_NO_COLUMNS),
        *(_snake(_clean(c)).fill_null(UNKNOWN).alias(c) for c in SNAKE_CASE_COLUMNS),
        _in_range("gestational_age", 0.0, 50.0).cast(pl.Float32).alias("gestational_age_weeks"),
        _clean("library_layout")
        .str.to_uppercase()
        .replace_strict(
            {"PAIRED": "PAIRED", "SINGLE": "SINGLE"}, default=UNKNOWN, return_dtype=pl.Utf8
        )
        .alias("library_layout"),
        _non_negative_int("spots").alias("read_count"),
        _non_negative_int("bases").alias("base_count"),
    )
    stage2 = stage1.with_columns(
        _age_category().alias("age_category"),
    )
    # Snake-casing can turn a non-empty value like "-" into "", which must also be unknown.
    stage2 = stage2.with_columns(
        pl.when(pl.col(c) == "").then(pl.lit(UNKNOWN)).otherwise(pl.col(c)).alias(c)
        for c in SNAKE_CASE_COLUMNS
    )
    return stage2.select(OUTPUT_COLUMNS)


@dataclass(frozen=True)
class NormaliseSummary:
    """Counts of values that were present in the input but lost during normalisation.

    - ``unknown_counts``: per cat column, number of rows equal to ``unknown`` in the output.
    - ``coerced_to_unknown``: per cat column, rows with a non-empty raw value that became
      ``unknown`` (unrecognised value).
    - ``coerced_to_null``: per num / text column, rows with a non-empty raw value that became
      null (unparseable or implausible).
    """

    row_count: int
    unknown_counts: dict[str, int] = field(default_factory=dict)
    coerced_to_unknown: dict[str, int] = field(default_factory=dict)
    coerced_to_null: dict[str, int] = field(default_factory=dict)


# Output cat column -> raw source column, for coercion counts.
_CAT_SOURCES: Mapping[str, str] = {
    **{c: c for c in CAT_COLUMNS},
    "age_unit": "age_units",
}
_NULLABLE_SOURCES: Mapping[str, str] = {**NUM_SOURCES, "paper_pmid": "paper_pmid"}


def summarise_normalisation(raw: pl.DataFrame, normalised: pl.DataFrame) -> NormaliseSummary:
    """Compare a raw frame with :func:`normalise_core` output and count coercions.

    ``age_category`` is not counted as coerced: an unrecognised source value falls back to
    the category derived from ``age_years``.
    """
    present = raw.select(
        _clean(src).is_not_null().alias(src)
        for src in {*_CAT_SOURCES.values(), *_NULLABLE_SOURCES.values()}
    )
    unknown_counts = normalised.select(
        (pl.col(c) == UNKNOWN).sum().alias(c) for c in CAT_COLUMNS
    ).row(0, named=True)
    coerced_unknown = (
        pl.concat(
            [present, normalised.select(CAT_COLUMNS).rename(lambda c: f"out__{c}")],
            how="horizontal",
        )
        .select(
            (pl.col(src) & (pl.col(f"out__{out}") == UNKNOWN)).sum().alias(out)
            for out, src in _CAT_SOURCES.items()
            if out != "age_category"
        )
        .row(0, named=True)
    )
    nullable_out = list(_NULLABLE_SOURCES)
    coerced_null = (
        pl.concat(
            [present, normalised.select(nullable_out).rename(lambda c: f"out__{c}")],
            how="horizontal",
        )
        .select(
            (pl.col(src) & pl.col(f"out__{out}").is_null()).sum().alias(out)
            for out, src in _NULLABLE_SOURCES.items()
        )
        .row(0, named=True)
    )
    return NormaliseSummary(
        row_count=normalised.height,
        unknown_counts={k: int(v) for k, v in unknown_counts.items()},
        coerced_to_unknown={k: int(v) for k, v in coerced_unknown.items()},
        coerced_to_null={k: int(v) for k, v in coerced_null.items()},
    )
