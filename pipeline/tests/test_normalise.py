from pathlib import Path
from typing import Any

import polars as pl
import pytest

from pipeline.normalise import (
    CAT_COLUMNS,
    OUTPUT_COLUMNS,
    UNKNOWN,
    normalise_core,
    summarise_normalisation,
)
from pipeline.raw import RAW_COLUMNS, read_raw

SYNTHETIC_CSV = Path(__file__).parents[2] / "data" / "synthetic" / "metadata_synthetic.csv"


def raw(*rows: dict[str, str | None]) -> pl.DataFrame:
    """Build an all-Utf8 raw frame; unspecified columns are null."""
    data: dict[str, list[str | None]] = {c: [] for c in RAW_COLUMNS}
    for i, row in enumerate(rows):
        for c in RAW_COLUMNS:
            data[c].append(row.get(c, f"SRRSYN{i:07d}" if c == "run_accession" else None))
    return pl.DataFrame(data, schema=dict.fromkeys(RAW_COLUMNS, pl.Utf8))


def out(**row: str | None) -> dict[str, Any]:
    return normalise_core(raw(row)).row(0, named=True)


# --- shape ---------------------------------------------------------------------------


def test_output_columns_exact_order_and_no_geo_or_health() -> None:
    df = normalise_core(raw({}))
    assert tuple(df.columns) == OUTPUT_COLUMNS
    assert not any(c.startswith(("country", "health")) or c == "continent" for c in df.columns)


def test_output_dtypes() -> None:
    schema = normalise_core(raw({})).schema
    assert schema["pub_year"] == pl.Int16
    for c in ("age_years", "bmi", "gestational_age_weeks"):
        assert schema[c] == pl.Float32
    for c in ("read_count", "base_count"):
        assert schema[c] == pl.Int64
    for c in CAT_COLUMNS:
        assert schema[c] == pl.Utf8


def test_row_order_preserved() -> None:
    df = normalise_core(raw({"run_accession": "B"}, {"run_accession": "A"}, {"run_accession": "C"}))
    assert df["run_accession"].to_list() == ["B", "A", "C"]


def test_empty_frame() -> None:
    assert normalise_core(raw()).height == 0


# --- categoricals ----------------------------------------------------------------------


@pytest.mark.parametrize("value", [None, "", "   "])
def test_missing_cat_values_become_unknown(value: str | None) -> None:
    row = out(**dict.fromkeys(CAT_COLUMNS, value), age_units=value)
    for c in CAT_COLUMNS:
        assert row[c] == UNKNOWN, c


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("female", "female"),
        ("Female", "female"),
        (" MALE ", "male"),
        ("F", "female"),
        ("m", "male"),
        ("other", UNKNOWN),
        (None, UNKNOWN),
    ],
)
def test_sex(value: str | None, expected: str) -> None:
    assert out(sex=value)["sex"] == expected


@pytest.mark.parametrize(
    "column", ["antibiotics", "smoker", "ever_smoker", "alcohol", "non_westernized", "premature"]
)
@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("yes", "yes"),
        ("Yes", "yes"),
        (" NO ", "no"),
        ("Y", "yes"),
        ("n", "no"),
        ("true", "yes"),
        ("False", "no"),
        ("1", "yes"),
        ("0", "no"),
        ("maybe", UNKNOWN),
        ("", UNKNOWN),
    ],
)
def test_yes_no_fields(column: str, value: str, expected: str) -> None:
    assert out(**{column: value})[column] == expected


@pytest.mark.parametrize(
    ("value", "expected"),
    [("PAIRED", "PAIRED"), ("paired", "PAIRED"), (" Single ", "SINGLE"), ("mixed", UNKNOWN)],
)
def test_library_layout(value: str, expected: str) -> None:
    assert out(library_layout=value)["library_layout"] == expected


@pytest.mark.parametrize(
    ("column", "value", "expected"),
    [
        ("lifestyle", "Hunter-gatherer", "hunter_gatherer"),
        ("lifestyle", "Fisher", "fisher"),
        ("diet", " Omnivore ", "omnivore"),
        ("born_method", "C-Section", "c_section"),
        ("feeding_practice", "Mixed feeding", "mixed_feeding"),
        ("diet", "--", UNKNOWN),
    ],
)
def test_snake_case_fields(column: str, value: str, expected: str) -> None:
    assert out(**{column: value})[column] == expected


@pytest.mark.parametrize(
    ("column", "value"),
    [
        ("instrument_model", "Illumina NovaSeq 6000"),
        ("instrument_platform", "ION_TORRENT"),
        ("body_site", "Cecum lumen"),
        ("study_accession", "PRJSYN0001"),
        ("dataset", "SynthStudy01_2023 (PRJSYN0001)"),
        ("cohort", "SynthStudy01_2023"),
        ("library_strategy", "WGS"),
        ("disease_subtype", "UC"),
    ],
)
def test_verbatim_cat_fields_keep_casing_but_are_stripped(column: str, value: str) -> None:
    assert out(**{column: f"  {value} "})[column] == value


# --- identity / text -------------------------------------------------------------------


@pytest.mark.parametrize(
    ("value", "expected"),
    [("37435755.0", "37435755"), ("37435755", "37435755"), ("", None), (None, None), ("n/a", None)],
)
def test_paper_pmid(value: str | None, expected: str | None) -> None:
    assert out(paper_pmid=value)["paper_pmid"] == expected


@pytest.mark.parametrize(
    ("value", "expected"), [("2016.0", 2016), ("2021", 2021), ("", None), ("unknown", None)]
)
def test_pub_year(value: str, expected: int | None) -> None:
    assert out(pub_year=value)["pub_year"] == expected


@pytest.mark.parametrize(
    "column", ["sample_accession", "experiment_accession", "subject_id", "timepoint"]
)
def test_text_columns_strip_and_empty_to_null(column: str) -> None:
    assert out(**{column: " x1 "})[column] == "x1"
    assert out(**{column: "  "})[column] is None


# --- age -------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("age", "unit", "years", "unit_out"),
    [
        ("43.0", "years", 43.0, "years"),
        ("18", "months", 1.5, "months"),
        ("365.25", "days", 1.0, "days"),
        ("49", "days_of_life", 49 / 365.25, "days_of_life"),
        ("40", "gestational_weeks", 0.0, "gestational_weeks"),
        ("30", None, 30.0, UNKNOWN),
        ("30", "", 30.0, UNKNOWN),
        ("30", " Years ", 30.0, "years"),
        ("30", "fortnights", None, UNKNOWN),
        (None, "years", None, "years"),
        ("abc", "years", None, "years"),
    ],
)
def test_age_units(age: str | None, unit: str | None, years: float | None, unit_out: str) -> None:
    row = out(age=age, age_units=unit)
    if years is None:
        assert row["age_years"] is None
    else:
        assert row["age_years"] == pytest.approx(years, rel=1e-6)
    assert row["age_unit"] == unit_out
    assert row["age_raw"] == (age.strip() if age and age.strip() else None)


@pytest.mark.parametrize(
    ("age", "unit", "expected"),
    [
        ("0", "years", 0.0),
        ("120", "years", 120.0),
        ("120.5", "years", None),
        ("-1", "years", None),
        ("200", "months", 200 / 12),
        ("1500", "months", None),
    ],
)
def test_age_plausibility(age: str, unit: str, expected: float | None) -> None:
    value = out(age=age, age_units=unit)["age_years"]
    if expected is None:
        assert value is None
    else:
        assert value == pytest.approx(expected, rel=1e-6)


def test_age_raw_keeps_original_string() -> None:
    row = out(age="250.0", age_units="years")
    assert row["age_raw"] == "250.0"
    assert row["age_years"] is None


@pytest.mark.parametrize(
    ("age", "unit", "expected"),
    [
        ("27", "days", "newborn"),
        ("28", "days", "infant"),
        ("11.9", "months", "infant"),
        ("1", "years", "child"),
        ("12.9", "years", "child"),
        ("13", "years", "adolescent"),
        ("17.9", "years", "adolescent"),
        ("18", "years", "adult"),
        ("64.9", "years", "adult"),
        ("65", "years", "senior"),
        ("40", "gestational_weeks", "newborn"),
        (None, None, UNKNOWN),
        ("200", "years", UNKNOWN),
    ],
)
def test_age_category_derived(age: str | None, unit: str | None, expected: str) -> None:
    assert out(age=age, age_units=unit)["age_category"] == expected


@pytest.mark.parametrize(
    ("source", "expected"),
    [("Adult", "adult"), (" senior ", "senior"), ("elderly", "adult"), ("", "adult")],
)
def test_age_category_from_source(source: str, expected: str) -> None:
    # unrecognised or empty source falls back to the derived category (40 y -> adult)
    assert out(age="40", age_units="years", age_category=source)["age_category"] == expected


def test_age_category_source_wins_over_derived() -> None:
    assert out(age="40", age_units="years", age_category="senior")["age_category"] == "senior"


# --- other numerics --------------------------------------------------------------------


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("22.5", 22.5),
        ("10", 10.0),
        ("80", 80.0),
        ("9.9", None),
        ("80.1", None),
        ("", None),
        ("x", None),
    ],
)
def test_bmi(value: str, expected: float | None) -> None:
    result = out(bmi=value)["bmi"]
    assert result == (pytest.approx(expected) if expected is not None else None)


@pytest.mark.parametrize(
    ("value", "expected"), [("38.5", 38.5), ("", None), ("-3", None), ("60", None)]
)
def test_gestational_age_weeks(value: str, expected: float | None) -> None:
    result = out(gestational_age=value)["gestational_age_weeks"]
    assert result == (pytest.approx(expected) if expected is not None else None)


@pytest.mark.parametrize(
    ("spots", "bases", "reads", "base_count"),
    [
        ("1040584.0", "37352727900.0", 1040584, 37352727900),
        ("1040584", "", 1040584, None),
        (None, "abc", None, None),
        ("-5", "0", None, 0),
    ],
)
def test_read_and_base_count(
    spots: str | None, bases: str | None, reads: int | None, base_count: int | None
) -> None:
    row = out(spots=spots, bases=bases)
    assert row["read_count"] == reads
    assert row["base_count"] == base_count


# --- summary ---------------------------------------------------------------------------


def test_summary_counts_coercions() -> None:
    frame = raw(
        {"sex": "other", "bmi": "200", "age": "30", "age_units": "years", "paper_pmid": "n/a"},
        {"sex": "female", "bmi": "22", "spots": "x", "lifestyle": "--"},
        {},
    )
    normalised = normalise_core(frame)
    summary = summarise_normalisation(frame, normalised)
    assert summary.row_count == 3
    assert summary.unknown_counts["sex"] == 2
    assert summary.coerced_to_unknown["sex"] == 1
    assert summary.coerced_to_unknown["lifestyle"] == 1
    assert summary.coerced_to_unknown["diet"] == 0
    assert summary.coerced_to_null["bmi"] == 1
    assert summary.coerced_to_null["read_count"] == 1
    assert summary.coerced_to_null["paper_pmid"] == 1
    assert summary.coerced_to_null["age_years"] == 0
    assert "age_category" not in summary.coerced_to_unknown


# --- full synthetic file ---------------------------------------------------------------


@pytest.fixture(scope="module")
def synthetic() -> tuple[pl.DataFrame, pl.DataFrame]:
    frame = read_raw(SYNTHETIC_CSV)
    return frame, normalise_core(frame)


def test_synthetic_row_count_and_key(synthetic: tuple[pl.DataFrame, pl.DataFrame]) -> None:
    frame, normalised = synthetic
    assert normalised.height == frame.height == 5000
    assert normalised["run_accession"].null_count() == 0
    assert normalised["run_accession"].n_unique() == normalised.height
    assert normalised["run_accession"].to_list() == frame["run_accession"].to_list()


def test_synthetic_cat_columns_never_null_or_empty(
    synthetic: tuple[pl.DataFrame, pl.DataFrame],
) -> None:
    _, normalised = synthetic
    for c in CAT_COLUMNS:
        assert normalised[c].null_count() == 0, c
        assert (normalised[c] == "").sum() == 0, c


def test_synthetic_closed_sets(synthetic: tuple[pl.DataFrame, pl.DataFrame]) -> None:
    _, normalised = synthetic
    assert set(normalised["sex"].unique()) <= {"female", "male", UNKNOWN}
    assert set(normalised["library_layout"].unique()) <= {"PAIRED", "SINGLE", UNKNOWN}
    assert set(normalised["antibiotics"].unique()) <= {"yes", "no", UNKNOWN}
    assert normalised["paper_pmid"].drop_nulls().str.contains(r"^\d+$").all()


def test_synthetic_summary_has_no_unexpected_coercions(
    synthetic: tuple[pl.DataFrame, pl.DataFrame],
) -> None:
    frame, normalised = synthetic
    summary = summarise_normalisation(frame, normalised)
    assert summary.row_count == 5000
    assert sum(summary.coerced_to_unknown.values()) == 0
    assert sum(summary.coerced_to_null.values()) == 0
