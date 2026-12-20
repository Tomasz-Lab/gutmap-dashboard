"""``summary.json``: headline stats for the landing page (issue #101)."""

from __future__ import annotations

import json
from datetime import UTC, datetime
from typing import Any

import polars as pl
import pytest

from pipeline.build import DEFAULT_INPUT, build_samples, write_dashboard_data
from pipeline.raw import read_raw
from pipeline.summary import summary_json


@pytest.fixture(scope="module")
def samples() -> pl.DataFrame:
    return build_samples(read_raw(DEFAULT_INPUT))


@pytest.fixture(scope="module")
def summary(tmp_path_factory: pytest.TempPathFactory, samples: pl.DataFrame) -> dict[str, Any]:
    out = tmp_path_factory.mktemp("data")
    manifest = write_dashboard_data(
        samples,
        out,
        data_version="synthetic-test",
        source="synthetic",
        created_at=datetime(2026, 12, 18, 12, 0, tzinfo=UTC),
    )
    assert manifest["files"]["summary"] == "summary.json"
    result: dict[str, Any] = json.loads((out / "summary.json").read_text(encoding="utf-8"))
    return result


def test_summary_shape(summary: dict[str, Any]) -> None:
    assert set(summary) == {
        "schema_version",
        "data_version",
        "source",
        "samples",
        "studies",
        "countries",
        "continents",
        "per_country",
        "unknown_country_samples",
    }
    assert summary["schema_version"] == 1
    assert summary["data_version"] == "synthetic-test"
    assert summary["source"] == "synthetic"
    for row in summary["per_country"]:
        assert set(row) == {"iso3", "name", "continent", "samples", "studies"}


def test_summary_counts_match_the_samples_table(
    summary: dict[str, Any], samples: pl.DataFrame
) -> None:
    assert summary["samples"] == samples.height == 5000
    assert summary["studies"] == 40
    assert summary["countries"] == 26
    assert summary["continents"] == 6
    per_country = summary["per_country"]
    assert len(per_country) == summary["countries"]
    assert (
        sum(r["samples"] for r in per_country) + summary["unknown_country_samples"]
        == (summary["samples"])
    )
    assert (
        summary["unknown_country_samples"]
        == (samples.get_column("country_iso3") == "unknown").sum()
    )
    assert all(r["iso3"] != "unknown" for r in per_country)
    counts = [r["samples"] for r in per_country]
    assert counts == sorted(counts, reverse=True)


def test_per_country_matches_a_direct_count(summary: dict[str, Any], samples: pl.DataFrame) -> None:
    for row in summary["per_country"]:
        subset = samples.filter(pl.col("country_iso3") == row["iso3"])
        assert row["samples"] == subset.height
        assert row["studies"] == subset.get_column("study_accession").n_unique()
        assert row["name"] == subset.get_column("country").first()
        assert row["continent"] == subset.get_column("continent").first()


def test_summary_is_small(samples: pl.DataFrame) -> None:
    text = json.dumps(summary_json(samples, data_version="v", source="synthetic"), indent=2)
    assert len(text.encode()) < 20_000


def test_unknown_values_are_not_counted() -> None:
    frame = pl.DataFrame(
        {
            "country_iso3": ["SWE", "SWE", "unknown", "POL", "unknown"],
            "country": ["Sweden", "Sweden", "unknown", "Poland", "unknown"],
            "continent": ["Europe", "Europe", "unknown", "Europe", "unknown"],
            "study_accession": ["PRJ1", "unknown", "PRJ2", "PRJ1", "unknown"],
        }
    )
    result = summary_json(frame, data_version="v", source="real")
    assert result["samples"] == 5
    assert result["studies"] == 2
    assert result["countries"] == 2
    assert result["continents"] == 1
    assert result["unknown_country_samples"] == 2
    assert result["per_country"] == [
        {"iso3": "SWE", "name": "Sweden", "continent": "Europe", "samples": 2, "studies": 1},
        {"iso3": "POL", "name": "Poland", "continent": "Europe", "samples": 1, "studies": 1},
    ]


def test_empty_table() -> None:
    frame = pl.DataFrame(
        {"country_iso3": [], "country": [], "continent": [], "study_accession": []},
        schema={c: pl.String for c in ("country_iso3", "country", "continent", "study_accession")},
    )
    result = summary_json(frame, data_version="v", source="synthetic")
    assert result["samples"] == 0
    assert result["countries"] == 0
    assert result["per_country"] == []
    assert result["unknown_country_samples"] == 0
