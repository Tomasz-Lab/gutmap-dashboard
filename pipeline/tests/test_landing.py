"""``landing.json``: studies and capped sample points for the landing's atlas (issue #102)."""

from __future__ import annotations

import gzip
import json
from typing import Any

import polars as pl
import pytest

from pipeline.build import DEFAULT_INPUT, build_samples
from pipeline.health import GROUPS
from pipeline.landing import POINT_CAP, _allocate, landing_json, sample_points
from pipeline.raw import read_raw
from pipeline.summary import summary_json


@pytest.fixture(scope="module")
def samples() -> pl.DataFrame:
    return build_samples(read_raw(DEFAULT_INPUT))


@pytest.fixture(scope="module")
def landing(samples: pl.DataFrame) -> dict[str, Any]:
    return landing_json(samples, data_version="synthetic-test", source="synthetic")


def test_shape(landing: dict[str, Any]) -> None:
    assert set(landing) == {
        "schema_version",
        "data_version",
        "source",
        "samples",
        "bases",
        "bases_unknown_samples",
        "unknown_study_samples",
        "health_groups",
        "sex_values",
        "studies",
        "points",
    }
    assert landing["health_groups"] == [g for g, _ in GROUPS]
    assert landing["sex_values"] == ["female", "male", "unknown"]
    for study in landing["studies"]:
        assert set(study) == {
            "accession",
            "dataset",
            "pmid",
            "pub_year",
            "samples",
            "bases",
            "health",
            "countries",
            "unknown_country_samples",
        }
        assert len(study["health"]) == len(GROUPS)


def test_totals_match_the_samples_table(landing: dict[str, Any], samples: pl.DataFrame) -> None:
    summary = summary_json(samples, data_version="v", source="synthetic")
    assert landing["samples"] == summary["samples"] == 5000
    assert len(landing["studies"]) == summary["studies"] == 40
    assert landing["bases"] == samples.get_column("base_count").sum()
    assert landing["bases_unknown_samples"] == samples.get_column("base_count").null_count()
    assert (
        sum(s["samples"] for s in landing["studies"]) + landing["unknown_study_samples"]
        == (landing["samples"])
    )
    countries = {c[0] for s in landing["studies"] for c in s["countries"]}
    assert len(countries) == summary["countries"]


def test_study_records_match_a_direct_count(landing: dict[str, Any], samples: pl.DataFrame) -> None:
    groups = [g for g, _ in GROUPS]
    for study in landing["studies"]:
        subset = samples.filter(pl.col("study_accession") == study["accession"])
        assert study["samples"] == subset.height
        assert study["bases"] == (subset.get_column("base_count").sum() or 0)
        assert study["dataset"] == subset.get_column("dataset").first()
        years = subset.get_column("pub_year").drop_nulls()
        assert study["pub_year"] == (years.min() if len(years) else None)
        assert sum(study["health"]) == subset.height
        assert study["health"][groups.index("unknown")] == (
            (subset.get_column("health_group") == "unknown").sum()
        )
        breakdown = study["countries"]
        assert sum(n for _, n, _ in breakdown) + study["unknown_country_samples"] == subset.height
        assert [n for _, n, _ in breakdown] == sorted((n for _, n, _ in breakdown), reverse=True)
        for iso3, n, health in breakdown:
            pair = subset.filter(pl.col("country_iso3") == iso3)
            assert n == pair.height
            assert sum(health) == n


def test_synthetic_points_cover_every_sample(
    landing: dict[str, Any], samples: pl.DataFrame
) -> None:
    points = landing["points"]
    assert points["cap"] == POINT_CAP
    assert points["count"] == samples.height
    for column in ("run", "study", "country", "health", "label", "sex", "age"):
        assert len(points[column]) == points["count"]
    assert sorted(points["run"]) == sorted(samples.get_column("run_accession").to_list())
    first = samples.row(by_predicate=pl.col("run_accession") == points["run"][0], named=True)
    assert points["isos"][points["country"][0]] == first["country_iso3"]
    assert landing["studies"][points["study"][0]]["accession"] == first["study_accession"]
    assert landing["health_groups"][points["health"][0]] == first["health_group"]
    assert points["health_labels"][points["label"][0]] == first["health_label"]
    assert landing["sex_values"][points["sex"][0]] == first["sex"]
    ages = [a for a in points["age"] if a is not None]
    assert ages
    assert all(isinstance(a, int | float) for a in ages)
    assert points["age"].count(None) == samples.get_column("age_years").null_count()


def test_allocate() -> None:
    assert _allocate([3, 2], 10) == [3, 2]
    assert sum(_allocate([500, 300, 200], 100)) == 100
    assert _allocate([500, 300, 200], 100) == [50, 30, 20]
    # every non-empty stratum keeps at least one point
    alloc = _allocate([1000, 1, 1, 0], 10)
    assert alloc[1:] == [1, 1, 0]
    assert sum(alloc) == 10


def _upscaled(samples: pl.DataFrame, copies: int) -> pl.DataFrame:
    """The synthetic table repeated with fresh run accessions and more studies (fake)."""
    frames = []
    for k in range(copies):
        frames.append(
            samples.with_columns(
                (pl.col("run_accession") + f"X{k}").alias("run_accession"),
                (pl.col("study_accession") + f"-{k % 10}").alias("study_accession"),
            )
        )
    return pl.concat(frames)


def test_points_are_capped_stratified_and_deterministic(samples: pl.DataFrame) -> None:
    big = _upscaled(samples, 3)
    points = sample_points(big, cap=4000)
    assert points.height == 4000
    again = sample_points(big.sample(fraction=1.0, shuffle=True, seed=1), cap=4000)
    assert points.get_column("run_accession").to_list() == (
        again.get_column("run_accession").to_list()
    )
    strata = big.select("study_accession", "country_iso3").unique()
    drawn = points.select("study_accession", "country_iso3").unique()
    assert drawn.height == strata.height


def test_landing_json_stays_small_at_real_scale(samples: pl.DataFrame) -> None:
    """~97k rows and 400 studies (fake, from the synthetic table): ≲ 150 kB gzip."""
    big = _upscaled(samples, 20)
    assert big.height == 100_000
    content = landing_json(big, data_version="v", source="synthetic")
    assert content["points"]["count"] <= POINT_CAP + len(content["studies"]) * 26
    text = json.dumps(content, ensure_ascii=False, separators=(",", ":"))
    size = len(gzip.compress(text.encode("utf-8"), compresslevel=9))
    assert size < 150_000, size


def test_unknown_study_and_country_are_counted_not_drawn() -> None:
    groups = ["healthy", "unknown", "healthy", "cancer"]
    frame = pl.DataFrame(
        {
            "run_accession": ["R1", "R2", "R3", "R4"],
            "study_accession": ["P1", "P1", "unknown", "P2"],
            "dataset": ["D1", "D1", "unknown", None],
            "paper_pmid": [None, "123", None, None],
            "pub_year": pl.Series([None, 2020, 2019, None], dtype=pl.Int16),
            "country_iso3": ["SWE", "unknown", "SWE", "POL"],
            "health_group": groups,
            "health_label": ["healthy", "unknown", "control", "colorectal cancer"],
            "sex": ["female", "unknown", "male", "female"],
            "age_years": pl.Series([30.04, None, 2.25, 61.0], dtype=pl.Float32),
            "base_count": pl.Series([10, None, 5, 7], dtype=pl.Int64),
        }
    )
    result = landing_json(frame, data_version="v", source="real")
    assert result["bases"] == 22
    assert result["bases_unknown_samples"] == 1
    assert result["unknown_study_samples"] == 1
    p1, p2 = result["studies"]
    assert p1["accession"] == "P1"
    assert p1["pmid"] == "123"
    assert p1["pub_year"] == 2020
    assert p1["bases"] == 10
    assert p1["unknown_country_samples"] == 1
    assert p1["countries"] == [["SWE", 1, [1, 0, 0, 0, 0, 0, 0, 0, 0, 0]]]
    assert p2["pub_year"] is None
    assert p2["dataset"] is None
    points = result["points"]
    assert points["count"] == 4
    # sorted by country, study, run: POL/P2, SWE/P1, SWE/unknown, unknown/P1
    assert points["run"] == ["R4", "R1", "R3", "R2"]
    assert points["study"] == [1, 0, -1, 0]
    assert points["age"] == [61, 30, 2.2, None]
