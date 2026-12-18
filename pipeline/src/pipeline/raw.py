"""Read and validate the raw gutMAP metadata CSV (36 columns, all strings)."""

from pathlib import Path

import pandera.polars as pa
import polars as pl

RAW_COLUMNS: tuple[str, ...] = (
    "run_accession",
    "sample_accession",
    "experiment_accession",
    "study_accession",
    "subject_id",
    "dataset",
    "cohort",
    "paper_pmid",
    "library_layout",
    "instrument_platform",
    "instrument_model",
    "library_strategy",
    "country",
    "sex",
    "age",
    "age_units",
    "bmi",
    "health_status",
    "disease_subtype",
    "antibiotics",
    "diet",
    "body_site",
    "smoker",
    "alcohol",
    "timepoint",
    "age_category",
    "pub_year",
    "non_westernized",
    "lifestyle",
    "born_method",
    "feeding_practice",
    "premature",
    "gestational_age",
    "ever_smoker",
    "spots",
    "bases",
)

RAW_SCHEMA = pa.DataFrameSchema(
    {
        name: pa.Column(
            pl.Utf8,
            nullable=name != "run_accession",
            unique=name == "run_accession",
        )
        for name in RAW_COLUMNS
    },
    strict=True,
    ordered=True,
    name="raw_metadata",
)


def read_raw(path: str | Path) -> pl.DataFrame:
    """Read the metadata CSV with every column as Utf8 (no type inference) and validate it.

    Raises ``pandera.errors.SchemaError`` if a column is missing or extra, or if
    ``run_accession`` is null or duplicated.
    """
    df = pl.read_csv(path, infer_schema=False)
    return validate_raw(df)


def validate_raw(df: pl.DataFrame) -> pl.DataFrame:
    """Validate a raw frame against :data:`RAW_SCHEMA` and return it unchanged."""
    return RAW_SCHEMA.validate(df)
