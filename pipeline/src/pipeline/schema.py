"""Output schema of ``samples.parquet`` (data contract, ``docs/data/output-schema.md``).

:data:`CONTRACT_COLUMNS` is the single source of truth for column order and kinds; the
pandera schema, the writer and ``columns.json`` are all driven by it.
"""

from __future__ import annotations

from collections.abc import Mapping
from functools import cache
from typing import Literal

import pandera.polars as pa
import polars as pl

from pipeline import normalise
from pipeline.countries import CONTINENTS, countries
from pipeline.health import GROUP_IDS, health_lookup

UNKNOWN = "unknown"
SCHEMA_VERSION = 1

ColumnKind = Literal["id", "text", "cat", "num"]

#: Contract columns in contract order, with their kind.
CONTRACT_COLUMNS: Mapping[str, ColumnKind] = {
    # identity
    "run_accession": "id",
    "sample_accession": "id",
    "experiment_accession": "id",
    "study_accession": "cat",
    "dataset": "cat",
    "cohort": "cat",
    "paper_pmid": "text",
    "subject_id": "text",
    "timepoint": "text",
    "pub_year": "num",
    # geography
    "country": "cat",
    "country_iso3": "cat",
    "continent": "cat",
    # host
    "sex": "cat",
    "age_years": "num",
    "age_raw": "text",
    "age_unit": "cat",
    "age_category": "cat",
    "bmi": "num",
    "antibiotics": "cat",
    "health_status_raw": "text",
    "health_label": "cat",
    "health_group": "cat",
    "disease_subtype": "cat",
    "diet": "cat",
    "smoker": "cat",
    "ever_smoker": "cat",
    "alcohol": "cat",
    "non_westernized": "cat",
    "lifestyle": "cat",
    "born_method": "cat",
    "feeding_practice": "cat",
    "premature": "cat",
    "gestational_age_weeks": "num",
    # technical
    "body_site": "cat",
    "library_layout": "cat",
    "library_strategy": "cat",
    "instrument_platform": "cat",
    "instrument_model": "cat",
    "read_count": "num",
    "base_count": "num",
}

#: Numeric column dtypes (every other column is Utf8).
NUM_DTYPES: Mapping[str, type[pl.DataType]] = {
    "pub_year": pl.Int16,
    "age_years": pl.Float32,
    "bmi": pl.Float32,
    "gestational_age_weeks": pl.Float32,
    "read_count": pl.Int64,
    "base_count": pl.Int64,
}

CAT_COLUMNS: tuple[str, ...] = tuple(c for c, k in CONTRACT_COLUMNS.items() if k == "cat")


def _closed_sets() -> dict[str, tuple[str, ...]]:
    """Allowed values per categorical column with a closed vocabulary."""
    labels = tuple(row["label"] for row in health_lookup()["labels"])
    yes_no = {c: normalise.YES_NO_VALUES for c in normalise.YES_NO_COLUMNS}
    return {
        "sex": normalise.SEX_VALUES,
        "age_unit": normalise.AGE_UNIT_VALUES,
        "age_category": normalise.AGE_CATEGORY_VALUES,
        "library_layout": normalise.LIBRARY_LAYOUT_VALUES,
        "continent": (*CONTINENTS, UNKNOWN),
        "country_iso3": (*sorted(countries()), UNKNOWN),
        "health_group": tuple(sorted(GROUP_IDS)),
        "health_label": labels,
        **yes_no,
    }


def _column(name: str, kind: ColumnKind, allowed: Mapping[str, tuple[str, ...]]) -> pa.Column:
    if kind == "num":
        return pa.Column(NUM_DTYPES[name], nullable=True)
    if kind == "cat":
        checks = [pa.Check.str_length(min_value=1)]
        if name in allowed:
            checks.append(pa.Check.isin(allowed[name]))
        return pa.Column(pl.Utf8, checks=checks, nullable=False)
    if name == "run_accession":
        return pa.Column(pl.Utf8, checks=pa.Check.str_length(min_value=1), unique=True)
    return pa.Column(pl.Utf8, nullable=True)


@cache
def output_schema() -> pa.DataFrameSchema:
    """Pandera schema for ``samples.parquet`` (strict, ordered)."""
    allowed = _closed_sets()
    return pa.DataFrameSchema(
        {name: _column(name, kind, allowed) for name, kind in CONTRACT_COLUMNS.items()},
        strict=True,
        ordered=True,
        name="samples",
    )


def validate_samples(df: pl.DataFrame) -> pl.DataFrame:
    """Validate an output frame against :func:`output_schema` and return it unchanged.

    Raises ``pandera.errors.SchemaError`` on the first violation.
    """
    return output_schema().validate(df)
