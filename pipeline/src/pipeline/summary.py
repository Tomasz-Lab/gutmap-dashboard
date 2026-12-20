"""Headline stats for the landing page (``summary.json``, ``docs/data/output-schema.md``).

Small, precomputed counts so the landing can show real numbers (and colour its map) without
loading ``samples.parquet``. Everything is derived from the validated samples table.
"""

from __future__ import annotations

from typing import Any

import polars as pl

from pipeline.countries import UNKNOWN
from pipeline.schema import SCHEMA_VERSION


def _known(column: str) -> pl.Expr:
    return pl.col(column) != UNKNOWN


def summary_json(samples: pl.DataFrame, *, data_version: str, source: str) -> dict[str, Any]:
    """Content of ``summary.json``.

    ``studies`` counts distinct known ``study_accession`` values; ``countries`` and
    ``continents`` count known values only (``unknown`` is reported separately as
    ``unknown_country_samples``). ``per_country`` is sorted by samples (desc), then ISO3.
    """
    per_country = (
        samples.filter(_known("country_iso3"))
        .group_by("country_iso3")
        .agg(
            pl.col("country").first().alias("name"),
            pl.col("continent").first(),
            pl.len().alias("samples"),
            pl.col("study_accession").filter(_known("study_accession")).n_unique().alias("studies"),
        )
        .rename({"country_iso3": "iso3"})
        .sort(["samples", "iso3"], descending=[True, False])
    )
    return {
        "schema_version": SCHEMA_VERSION,
        "data_version": data_version,
        "source": source,
        "samples": samples.height,
        "studies": samples.filter(_known("study_accession"))
        .get_column("study_accession")
        .n_unique(),
        "countries": per_country.height,
        "continents": samples.filter(_known("continent")).get_column("continent").n_unique(),
        "per_country": [
            {
                "iso3": row["iso3"],
                "name": row["name"],
                "continent": row["continent"],
                "samples": int(row["samples"]),
                "studies": int(row["studies"]),
            }
            for row in per_country.iter_rows(named=True)
        ],
        "unknown_country_samples": int(samples.filter(~_known("country_iso3")).height),
    }
