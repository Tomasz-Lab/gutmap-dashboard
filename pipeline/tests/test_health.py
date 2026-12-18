import csv
from importlib.resources import files
from pathlib import Path

import polars as pl
import pytest

from pipeline.health import GROUP_IDS, GROUPS, health_lookup, match_key, normalise_health

SYNTHETIC = Path(__file__).resolve().parents[2] / "data" / "synthetic" / "metadata_synthetic.csv"


def _frame(*values: str | None) -> pl.DataFrame:
    return pl.DataFrame(
        {"run_accession": [f"R{i}" for i in range(len(values))], "health_status": values},
        schema={"run_accession": pl.String, "health_status": pl.String},
    )


def test_every_synthetic_value_maps() -> None:
    raw = pl.read_csv(SYNTHETIC, infer_schema_length=0)
    out = normalise_health(raw)
    assert out.height == raw.height
    assert out.get_column("run_accession").to_list() == raw.get_column("run_accession").to_list()
    assert (
        out.get_column("health_status_raw").to_list() == raw.get_column("health_status").to_list()
    )
    for column in ("health_label", "health_group"):
        assert out.get_column(column).null_count() == 0
        assert (out.get_column(column) == "").sum() == 0
    labels = {row["label"] for row in health_lookup()["labels"]}
    assert set(out.get_column("health_label").unique()) <= labels
    assert set(out.get_column("health_group").unique()) <= GROUP_IDS


@pytest.mark.parametrize(
    ("raw", "label", "group"),
    [
        ("healthy", "healthy", "healthy"),
        ("Healthy", "healthy", "healthy"),
        ("  Healthy   control ", "healthy", "healthy"),
        ("control", "control", "healthy"),
        ("population-based", "population-based cohort", "population"),
        ("Crohn's Disease", "Crohn's disease", "gi_ibd"),
        ("hiv", "HIV infection", "infection"),
        ("preterm infant", "preterm infant", "infant_preterm"),
    ],
)
def test_mapping(raw: str, label: str, group: str) -> None:
    out = normalise_health(_frame(raw)).row(0, named=True)
    assert out == {
        "run_accession": "R0",
        "health_status_raw": raw,
        "health_label": label,
        "health_group": group,
    }


@pytest.mark.parametrize("raw", [None, "", "  "])
def test_empty_becomes_unknown(raw: str | None) -> None:
    out = normalise_health(_frame("healthy", raw)).row(1, named=True)
    assert out["health_status_raw"] is None
    assert (out["health_label"], out["health_group"]) == ("unknown", "unknown")


def test_unmapped_raises_with_values() -> None:
    with pytest.raises(ValueError, match=r"unmapped health_status values \(2\).*gout.*scurvy"):
        normalise_health(_frame("healthy", "scurvy", "gout", "scurvy"))


def test_vocabulary_csv_integrity() -> None:
    text = files("pipeline").joinpath("vocab", "health.csv").read_text(encoding="utf-8")
    rows = list(csv.DictReader(text.splitlines()))
    keys = [match_key(row["raw"]) for row in rows]
    assert len(keys) == len(set(keys))
    assert all(row["raw"] == match_key(row["raw"]) for row in rows)  # stored normalised
    assert {row["group"] for row in rows} <= GROUP_IDS


def test_health_lookup_shape() -> None:
    lookup = health_lookup()
    assert [g["id"] for g in lookup["groups"]] == [group_id for group_id, _ in GROUPS]
    assert lookup["groups"][-1] == {"id": "unknown", "label": "Unknown"}
    labels = [entry["label"] for entry in lookup["labels"]]
    assert len(labels) == len(set(labels))
    assert {"label": "unknown", "group": "unknown"} in lookup["labels"]
    assert {"label": "healthy", "group": "healthy"} in lookup["labels"]
    group_order = [g["id"] for g in lookup["groups"]]
    positions = [group_order.index(entry["group"]) for entry in lookup["labels"]]
    assert positions == sorted(positions)


def test_all_empty_input() -> None:
    out = normalise_health(_frame(None, "", " "))
    assert out.get_column("health_status_raw").null_count() == 3
    assert set(out.get_column("health_label")) == {"unknown"}
    assert set(out.get_column("health_group")) == {"unknown"}
