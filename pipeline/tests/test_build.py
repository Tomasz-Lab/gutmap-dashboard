import json
from datetime import UTC, date, datetime
from pathlib import Path
from typing import Any

import pandera.errors
import polars as pl
import pyarrow as pa  # type: ignore[import-untyped]
import pyarrow.parquet as pq  # type: ignore[import-untyped]
import pytest

from pipeline.__main__ import main
from pipeline.build import DEFAULT_INPUT, build_samples, default_data_version, write_dashboard_data
from pipeline.columns import columns_json
from pipeline.health import GROUP_IDS
from pipeline.raw import read_raw
from pipeline.schema import CAT_COLUMNS, CONTRACT_COLUMNS, NUM_DTYPES, validate_samples

SYNTHETIC = Path(__file__).resolve().parents[2] / "data" / "synthetic" / "metadata_synthetic.csv"
SIZE_BUDGET_BYTES = 5_000_000
ARROW_TYPES: dict[type[pl.DataType], Any] = {
    pl.Int16: pa.int16(),
    pl.Int64: pa.int64(),
    pl.Float32: pa.float32(),
}


@pytest.fixture(scope="module")
def raw() -> pl.DataFrame:
    return read_raw(SYNTHETIC)


@pytest.fixture(scope="module")
def samples(raw: pl.DataFrame) -> pl.DataFrame:
    return build_samples(raw)


@pytest.fixture(scope="module")
def built(tmp_path_factory: pytest.TempPathFactory, samples: pl.DataFrame) -> Path:
    out = tmp_path_factory.mktemp("data")
    write_dashboard_data(
        samples,
        out,
        data_version="synthetic-test",
        source="synthetic",
        created_at=datetime(2026, 12, 18, 12, 0, tzinfo=UTC),
    )
    return out


def _json(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


def test_default_input_is_the_synthetic_csv() -> None:
    assert DEFAULT_INPUT == SYNTHETIC


def test_build_keeps_every_row_in_order(raw: pl.DataFrame, samples: pl.DataFrame) -> None:
    assert samples.height == raw.height
    assert (
        samples.get_column("run_accession").to_list() == raw.get_column("run_accession").to_list()
    )


def test_build_has_contract_columns_and_types(samples: pl.DataFrame) -> None:
    assert samples.columns == list(CONTRACT_COLUMNS)
    for name, kind in CONTRACT_COLUMNS.items():
        expected = NUM_DTYPES[name] if kind == "num" else pl.String
        assert samples.schema[name] == expected, name
    for name in CAT_COLUMNS:
        column = samples.get_column(name)
        assert column.null_count() == 0, name
        assert (column == "").sum() == 0, name


def test_schema_rejects_duplicate_run_accession(samples: pl.DataFrame) -> None:
    broken = pl.concat([samples.head(2), samples.head(1)])
    with pytest.raises(pandera.errors.SchemaError):
        validate_samples(broken)


@pytest.mark.parametrize(
    ("column", "value"),
    [
        ("sex", "other"),
        ("country_iso3", "XXX"),
        ("health_label", "not a label"),
        ("health_group", "nope"),
        ("continent", "Atlantis"),
        ("library_layout", "paired"),
    ],
)
def test_schema_rejects_values_outside_vocabularies(
    samples: pl.DataFrame, column: str, value: str
) -> None:
    broken = samples.head(3).with_columns(pl.lit(value).alias(column))
    with pytest.raises(pandera.errors.SchemaError):
        validate_samples(broken)


@pytest.mark.parametrize("value", [None, ""])
def test_schema_rejects_missing_categorical(samples: pl.DataFrame, value: str | None) -> None:
    broken = samples.head(3).with_columns(pl.lit(value, dtype=pl.String).alias("cohort"))
    with pytest.raises(pandera.errors.SchemaError):
        validate_samples(broken)


def test_parquet_is_snappy_and_dictionary_encoded(built: Path) -> None:
    metadata = pq.ParquetFile(built / "samples.parquet").metadata
    assert metadata.num_rows == 5000
    for rg in range(metadata.num_row_groups):
        for i in range(metadata.num_columns):
            chunk = metadata.row_group(rg).column(i)
            assert chunk.compression == "SNAPPY", chunk.path_in_schema
            if chunk.path_in_schema in CAT_COLUMNS:
                assert any("DICTIONARY" in e for e in chunk.encodings), chunk.path_in_schema


def test_parquet_round_trip_columns_and_types(built: Path, samples: pl.DataFrame) -> None:
    table = pq.read_table(built / "samples.parquet")
    assert table.num_rows == samples.height
    assert table.column_names == list(CONTRACT_COLUMNS)
    for name, kind in CONTRACT_COLUMNS.items():
        field_type = table.schema.field(name).type
        if kind == "num":
            assert field_type == ARROW_TYPES[NUM_DTYPES[name]], name
        else:
            assert pa.types.is_string(field_type) or pa.types.is_large_string(field_type), name
    assert pl.read_parquet(built / "samples.parquet").equals(samples)


def test_manifest(built: Path) -> None:
    manifest = _json(built / "manifest.json")
    assert manifest == {
        "schema_version": 1,
        "data_version": "synthetic-test",
        "source": "synthetic",
        "created_at": "2026-12-18T12:00:00Z",
        "row_count": 5000,
        "files": {
            "samples": "samples.parquet",
            "countries": "countries.json",
            "health": "health.json",
            "columns": "columns.json",
            "summary": "summary.json",
            "landing": "landing.json",
        },
    }
    for name in manifest["files"].values():
        assert (built / name).is_file()


def test_countries_json_covers_the_data(built: Path, samples: pl.DataFrame) -> None:
    rows = _json(built / "countries.json")
    assert rows
    assert all(set(r) == {"iso3", "name", "continent"} for r in rows)
    iso3s = {r["iso3"] for r in rows}
    in_data = set(samples.get_column("country_iso3").unique().to_list()) - {"unknown"}
    assert in_data <= iso3s


def test_health_json_covers_the_data(built: Path, samples: pl.DataFrame) -> None:
    health = _json(built / "health.json")
    assert [g["id"] for g in health["groups"]][-1] == "unknown"
    assert {g["id"] for g in health["groups"]} == GROUP_IDS
    labels = {r["label"]: r["group"] for r in health["labels"]}
    assert labels["unknown"] == "unknown"
    assert set(samples.get_column("health_label").unique().to_list()) <= labels.keys()


def test_columns_json_matches_contract(built: Path) -> None:
    rows = _json(built / "columns.json")
    assert rows == columns_json()
    assert [r["name"] for r in rows] == list(CONTRACT_COLUMNS)
    allowed_keys = {"name", "label", "kind", "group", "unit", "filter", "default_visible"}
    for r in rows:
        assert set(r) <= allowed_keys
        assert r["kind"] == CONTRACT_COLUMNS[r["name"]]
        assert r["group"] in {"identity", "geography", "host", "technical"}
        assert r["filter"] in {"checkbox", "multiselect", "range", "none"}
        assert isinstance(r["default_visible"], bool)
        if r["filter"] == "range":
            assert r["kind"] == "num"
        if r["filter"] in {"checkbox", "multiselect"}:
            assert r["kind"] == "cat"
    assert any(r["default_visible"] for r in rows)


def test_size_budget(built: Path) -> None:
    total = sum(f.stat().st_size for f in built.iterdir())
    assert total < SIZE_BUDGET_BYTES


def test_default_data_version() -> None:
    assert default_data_version("synthetic", date(2026, 12, 18)) == "synthetic-2026-12-18"


def test_cli_build(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    out = tmp_path / "data"
    code = main(["build", "--input", str(SYNTHETIC), "--out", str(out), "--data-version", "v-test"])
    assert code == 0
    manifest = _json(out / "manifest.json")
    assert manifest["data_version"] == "v-test"
    assert manifest["source"] == "synthetic"
    assert manifest["row_count"] == 5000
    assert "wrote 5000 rows" in capsys.readouterr().out


def test_cli_build_default_data_version(tmp_path: Path) -> None:
    assert main(["build", "--out", str(tmp_path), "--source", "real"]) == 0
    manifest = _json(tmp_path / "manifest.json")
    assert manifest["source"] == "real"
    assert manifest["data_version"].startswith("real-")
