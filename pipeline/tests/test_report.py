from datetime import UTC, datetime
from pathlib import Path

import polars as pl
import pytest

from pipeline.__main__ import main
from pipeline.raw import read_raw
from pipeline.report import DEFAULT_REPORT, build_report
from pipeline.schema import CONTRACT_COLUMNS

SYNTHETIC = Path(__file__).resolve().parents[2] / "data" / "synthetic" / "metadata_synthetic.csv"
REPO_ROOT = Path(__file__).resolve().parents[2]


@pytest.fixture(scope="module")
def raw() -> pl.DataFrame:
    return read_raw(SYNTHETIC)


@pytest.fixture(scope="module")
def report(raw: pl.DataFrame) -> str:
    return build_report(raw, source="test.csv", created_at=datetime(2026, 12, 18, tzinfo=UTC))


def _row(report: str, column: str) -> list[str]:
    """Cells of the fill-rate row for ``column``."""
    line = next(line for line in report.splitlines() if line.startswith(f"| `{column}` | "))
    return [cell.strip() for cell in line.strip("|").split("|")]


def test_header(report: str) -> None:
    assert report.startswith("# gutMAP metadata report\n")
    assert "- Source: `test.csv`" in report
    assert "- Created: 2026-12-18T00:00:00Z" in report
    assert "- Rows: 5000" in report


def test_sections_present(report: str) -> None:
    for heading in (
        "## Fill rate",
        "## Top values (categorical columns)",
        "## Numeric columns",
        "## Normalisation warnings",
    ):
        assert heading in report


def test_fill_rate_covers_every_column_and_adds_up(report: str) -> None:
    for column in CONTRACT_COLUMNS:
        cells = _row(report, column)
        known, unknown = int(cells[3]), int(cells[4])
        assert known + unknown == 5000, column
    assert _row(report, "run_accession")[3:6] == ["5000", "0", "100.0%"]


def test_fill_rate_matches_data(raw: pl.DataFrame, report: str) -> None:
    sex_known = int(_row(report, "sex")[3])
    raw_sex = raw.get_column("sex").str.strip_chars().str.to_lowercase()
    assert sex_known == int(raw_sex.is_in(["female", "male", "f", "m"]).sum())
    bmi_known = int(_row(report, "bmi")[3])
    assert (
        bmi_known == raw.get_column("bmi").cast(pl.Float64, strict=False).is_between(10, 80).sum()
    )


def test_top_values_for_every_categorical(report: str) -> None:
    for column, kind in CONTRACT_COLUMNS.items():
        assert (f"### `{column}` (" in report) == (kind == "cat"), column
    assert "| healthy |" in report


def test_numeric_summary(report: str) -> None:
    numeric = report.split("## Numeric columns", 1)[1]
    line = next(line for line in numeric.splitlines() if line.startswith("| `pub_year` | "))
    cells = [cell.strip() for cell in line.strip("|").split("|")]
    assert cells[3] == "2014"  # min, no thousands separator
    assert cells[6] == "2023"  # max


def test_normalisation_warnings_count_coercions(raw: pl.DataFrame) -> None:
    broken = raw.head(10).with_columns(
        pl.Series("sex", ["alien"] * 3 + [None] * 7, dtype=pl.String),
        pl.Series("bmi", ["999"] * 2 + [None] * 8, dtype=pl.String),
    )
    text = build_report(broken, source="x")
    warnings = text.split("## Normalisation warnings", 1)[1]
    assert "| `sex` | unknown | 3 |" in warnings
    assert "| `bmi` | null | 2 |" in warnings


def test_no_warnings_on_clean_input(report: str) -> None:
    assert "| *none* | | 0 |" in report.split("## Normalisation warnings", 1)[1]


def test_default_output_is_git_ignored_processed_dir() -> None:
    assert DEFAULT_REPORT == REPO_ROOT / "data" / "processed" / "report.md"
    assert "data/processed/" in (REPO_ROOT / ".gitignore").read_text().splitlines()


def test_cli_report(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    out = tmp_path / "nested" / "report.md"
    assert main(["report", "--input", str(SYNTHETIC), "--out", str(out)]) == 0
    assert out.read_text(encoding="utf-8").startswith("# gutMAP metadata report")
    assert "wrote report" in capsys.readouterr().out
