from pathlib import Path

import pandera.errors
import polars as pl
import pytest

from pipeline.raw import RAW_COLUMNS, read_raw, validate_raw

SYNTHETIC_CSV = Path(__file__).parents[2] / "data" / "synthetic" / "metadata_synthetic.csv"


def _raw_frame(rows: int = 2) -> pl.DataFrame:
    data: dict[str, list[str | None]] = {c: [None] * rows for c in RAW_COLUMNS}
    data["run_accession"] = [f"SRRSYN{i:07d}" for i in range(rows)]
    return pl.DataFrame(data, schema=dict.fromkeys(RAW_COLUMNS, pl.Utf8))


def test_raw_columns_are_the_36_contract_inputs() -> None:
    assert len(RAW_COLUMNS) == 36
    assert len(set(RAW_COLUMNS)) == 36
    assert RAW_COLUMNS[0] == "run_accession"


def test_read_raw_synthetic_reads_everything_as_strings() -> None:
    df = read_raw(SYNTHETIC_CSV)
    assert df.height == 5000
    assert df.columns == list(RAW_COLUMNS)
    assert all(dtype == pl.Utf8 for dtype in df.dtypes)
    # no type inference: numeric-looking values stay as their original text
    assert df["paper_pmid"].drop_nulls()[0].endswith(".0")


def test_read_raw_accepts_str_path(tmp_path: Path) -> None:
    path = tmp_path / "raw.csv"
    _raw_frame().write_csv(path)
    assert read_raw(str(path)).height == 2


def test_validate_raw_rejects_missing_column() -> None:
    with pytest.raises(pandera.errors.SchemaError):
        validate_raw(_raw_frame().drop("bases"))


def test_validate_raw_rejects_extra_column() -> None:
    with pytest.raises(pandera.errors.SchemaError):
        validate_raw(_raw_frame().with_columns(pl.lit("x").alias("extra")))


def test_validate_raw_rejects_duplicate_run_accession() -> None:
    df = _raw_frame().with_columns(pl.lit("SRRSYN0000001").alias("run_accession"))
    with pytest.raises(pandera.errors.SchemaError):
        validate_raw(df)


def test_validate_raw_rejects_null_run_accession() -> None:
    df = _raw_frame(1).with_columns(pl.lit(None, dtype=pl.Utf8).alias("run_accession"))
    with pytest.raises(pandera.errors.SchemaError):
        validate_raw(df)
