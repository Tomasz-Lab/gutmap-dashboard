"""Data for the landing page's sample atlas (``landing.json``, ``docs/data/output-schema.md``).

The landing draws every study as a "colony" inside each country it sampled, and at the deepest
zoom one cell per sample. ``landing.json`` holds what that needs without ``samples.parquet``:

- per-study records (accession, dataset, PMID, publication year, samples, bases) with a
  per-country breakdown and health-group counts, so every number the landing shows is a full
  count from the data;
- a capped, deterministic set of sample points (run, study, country, health, sex, age) for the
  cells and the hover card. Up to :data:`POINT_CAP` points; above that, points are allocated
  to each (study, country) pair in proportion to its size, at least one per pair, and chosen
  by a stable hash of ``run_accession`` (the same runs are picked in every build).

Per-country totals are not repeated here; the landing reads them from ``summary.json``.
"""

from __future__ import annotations

import zlib
from typing import Any

import polars as pl

from pipeline.health import GROUPS
from pipeline.normalise import SEX_VALUES
from pipeline.schema import SCHEMA_VERSION, UNKNOWN

#: Most sample points written to ``landing.json`` (keeps the real ~97k data ≲ 150 kB gzip).
POINT_CAP = 8000

HEALTH_GROUP_IDS: tuple[str, ...] = tuple(group_id for group_id, _ in GROUPS)


def _first_non_null(column: str) -> pl.Expr:
    return pl.col(column).drop_nulls().first()


def _health_counts(frame: pl.DataFrame, keys: list[str]) -> dict[tuple[str, ...], list[int]]:
    """``{key tuple: [count per HEALTH_GROUP_IDS]}``."""
    counts = frame.group_by([*keys, "health_group"]).len()
    out: dict[tuple[str, ...], list[int]] = {}
    index = {g: i for i, g in enumerate(HEALTH_GROUP_IDS)}
    for row in counts.iter_rows(named=True):
        key = tuple(row[k] for k in keys)
        out.setdefault(key, [0] * len(HEALTH_GROUP_IDS))[index[row["health_group"]]] += row["len"]
    return out


def _allocate(sizes: list[int], cap: int) -> list[int]:
    """Points per stratum: all of them when they fit, else proportional (largest remainder),
    at least one per non-empty stratum. The sum never exceeds ``max(cap, len(sizes))``."""
    total = sum(sizes)
    if total <= cap:
        return list(sizes)
    floors = [1 if n else 0 for n in sizes]
    budget = max(0, cap - sum(floors))
    rest = [n - f for n, f in zip(sizes, floors, strict=True)]
    rest_total = sum(rest) or 1
    shares = [r * budget / rest_total for r in rest]
    alloc = [int(s) for s in shares]
    left = budget - sum(alloc)
    order = sorted(range(len(sizes)), key=lambda i: (-(shares[i] - alloc[i]), i))
    for i in order[:left]:
        alloc[i] += 1
    return [f + min(a, r) for f, a, r in zip(floors, alloc, rest, strict=True)]


def sample_points(samples: pl.DataFrame, cap: int = POINT_CAP) -> pl.DataFrame:
    """Deterministic, stratified subset of rows (all rows when ``height <= cap``).

    Strata are (``study_accession``, ``country_iso3``) pairs; within a stratum rows are taken
    in order of a stable hash of ``run_accession``. Returned sorted by country, study, run.
    """
    keys = ["study_accession", "country_iso3"]
    # crc32 is stable across builds and library versions (polars' hash is not).
    stable = [zlib.crc32(run.encode("utf-8")) for run in samples.get_column("run_accession")]
    ranked = samples.with_columns(
        pl.Series("_h", stable, dtype=pl.UInt32),
    ).with_columns(
        pl.col("_h").rank("ordinal").over(keys).alias("_rank"),
    )
    if samples.height > cap:
        strata = samples.group_by(keys).len().sort(keys)
        alloc = _allocate(strata.get_column("len").to_list(), cap)
        quota = strata.with_columns(pl.Series("_quota", alloc, dtype=pl.UInt32)).drop("len")
        ranked = ranked.join(quota, on=keys).filter(pl.col("_rank") <= pl.col("_quota"))
    return ranked.drop([c for c in ("_h", "_rank", "_quota") if c in ranked.columns]).sort(
        ["country_iso3", "study_accession", "run_accession"]
    )


def _round_age(value: float | None) -> float | int | None:
    if value is None:
        return None
    rounded = round(float(value), 1)
    return int(rounded) if rounded.is_integer() else rounded


def landing_json(
    samples: pl.DataFrame,
    *,
    data_version: str,
    source: str,
    cap: int = POINT_CAP,
) -> dict[str, Any]:
    """Content of ``landing.json``.

    ``studies`` lists every known ``study_accession`` (sorted by accession); samples with an
    ``unknown`` study are counted in ``unknown_study_samples`` and are not drawn. Each study's
    ``countries`` breakdown lists ``[iso3, samples, health counts]`` per known country (sorted
    by samples desc, then ISO3); its samples with an unknown country are in
    ``unknown_country_samples``. ``bases`` sums the known ``base_count`` values;
    ``bases_unknown_samples`` counts the runs without one. ``pub_year`` and ``pmid`` are the
    first non-null value of the study (they are constant per study in gutMAP).
    """
    known_study = samples.filter(pl.col("study_accession") != UNKNOWN)
    studies = (
        known_study.group_by("study_accession")
        .agg(
            _first_non_null("dataset").alias("dataset"),
            _first_non_null("paper_pmid").alias("pmid"),
            pl.col("pub_year").drop_nulls().min().alias("pub_year"),
            pl.len().alias("samples"),
            pl.col("base_count").sum().alias("bases"),
            (pl.col("country_iso3") == UNKNOWN).sum().alias("unknown_country_samples"),
        )
        .sort("study_accession")
    )
    known_both = known_study.filter(pl.col("country_iso3") != UNKNOWN)
    pair_health = _health_counts(known_both, ["study_accession", "country_iso3"])
    study_health = _health_counts(known_study, ["study_accession"])
    pairs = (
        known_both.group_by(["study_accession", "country_iso3"])
        .len()
        .sort(["study_accession", "len", "country_iso3"], descending=[False, True, False])
    )
    by_study: dict[str, list[list[Any]]] = {}
    for row in pairs.iter_rows(named=True):
        acc, iso3 = row["study_accession"], row["country_iso3"]
        by_study.setdefault(acc, []).append([iso3, int(row["len"]), pair_health[(acc, iso3)]])

    study_list = [
        {
            "accession": row["study_accession"],
            "dataset": row["dataset"],
            "pmid": row["pmid"],
            "pub_year": None if row["pub_year"] is None else int(row["pub_year"]),
            "samples": int(row["samples"]),
            "bases": int(row["bases"] or 0),
            "health": study_health[(row["study_accession"],)],
            "countries": by_study.get(row["study_accession"], []),
            "unknown_country_samples": int(row["unknown_country_samples"]),
        }
        for row in studies.iter_rows(named=True)
    ]
    study_index = {s["accession"]: i for i, s in enumerate(study_list)}

    points = sample_points(samples, cap)
    isos = sorted(points.get_column("country_iso3").unique().to_list())
    iso_index = {iso: i for i, iso in enumerate(isos)}
    labels = sorted(points.get_column("health_label").unique().to_list())
    label_index = {label: i for i, label in enumerate(labels)}
    group_index = {g: i for i, g in enumerate(HEALTH_GROUP_IDS)}
    sex_index = {s: i for i, s in enumerate(SEX_VALUES)}

    return {
        "schema_version": SCHEMA_VERSION,
        "data_version": data_version,
        "source": source,
        "samples": samples.height,
        "bases": int(samples.get_column("base_count").sum() or 0),
        "bases_unknown_samples": int(samples.get_column("base_count").null_count()),
        "unknown_study_samples": samples.height - known_study.height,
        "health_groups": list(HEALTH_GROUP_IDS),
        "sex_values": list(SEX_VALUES),
        "studies": study_list,
        "points": {
            "cap": cap,
            "count": points.height,
            "isos": isos,
            "health_labels": labels,
            "run": points.get_column("run_accession").to_list(),
            "study": [study_index.get(s, -1) for s in points.get_column("study_accession")],
            "country": [iso_index[c] for c in points.get_column("country_iso3")],
            "health": [group_index[g] for g in points.get_column("health_group")],
            "label": [label_index[x] for x in points.get_column("health_label")],
            "sex": [sex_index[s] for s in points.get_column("sex")],
            "age": [_round_age(a) for a in points.get_column("age_years")],
        },
    }
