import csv
from importlib.resources import files
from pathlib import Path

import polars as pl
import pytest

from pipeline.countries import (
    CONTINENTS,
    countries,
    countries_lookup,
    lookup_iso3,
    normalise_country,
)

SYNTHETIC = Path(__file__).resolve().parents[2] / "data" / "synthetic" / "metadata_synthetic.csv"


def _frame(*values: str | None) -> pl.DataFrame:
    return pl.DataFrame({"run_accession": [f"R{i}" for i in range(len(values))], "country": values})


def test_every_synthetic_country_maps() -> None:
    raw = pl.read_csv(SYNTHETIC, infer_schema_length=0)
    out = normalise_country(raw)
    assert out.height == raw.height
    assert out.get_column("run_accession").to_list() == raw.get_column("run_accession").to_list()
    for column in ("country", "country_iso3", "continent"):
        assert out.get_column(column).null_count() == 0
        assert (out.get_column(column) == "").sum() == 0
    known = set(countries())
    assert set(out.get_column("country_iso3").unique()) - {"unknown"} <= known


@pytest.mark.parametrize(
    ("raw", "iso3", "name", "continent"),
    [
        ("USA", "USA", "United States of America", "North America"),
        ("United States", "USA", "United States of America", "North America"),
        ("us", "USA", "United States of America", "North America"),
        ("UK", "GBR", "United Kingdom", "Europe"),
        ("Great Britain", "GBR", "United Kingdom", "Europe"),
        ("Korea", "KOR", "South Korea", "Asia"),
        ("Republic of Korea", "KOR", "South Korea", "Asia"),
        ("Korea, Republic of", "KOR", "South Korea", "Asia"),
        ("Viet Nam", "VNM", "Vietnam", "Asia"),
        ("Russian Federation", "RUS", "Russia", "Europe"),
        ("Czech Republic", "CZE", "Czechia", "Europe"),
        ("  germany  ", "DEU", "Germany", "Europe"),
        ("SWE", "SWE", "Sweden", "Europe"),
        ("Türkiye", "TUR", "Turkey", "Asia"),
        ("Tanzania, United Republic of", "TZA", "Tanzania", "Africa"),
        ("Fiji", "FJI", "Fiji", "Oceania"),
    ],
)
def test_aliases_and_names(raw: str, iso3: str, name: str, continent: str) -> None:
    out = normalise_country(_frame(raw)).row(0, named=True)
    assert (out["country"], out["country_iso3"], out["continent"]) == (name, iso3, continent)


@pytest.mark.parametrize("raw", [None, "", "   "])
def test_empty_becomes_unknown(raw: str | None) -> None:
    out = normalise_country(_frame("Germany", raw)).row(1, named=True)
    assert (out["country"], out["country_iso3"], out["continent"]) == (
        "unknown",
        "unknown",
        "unknown",
    )


def test_unmapped_raises_with_values() -> None:
    with pytest.raises(ValueError, match=r"unmapped country values \(2\).*Atlantis.*Narnia"):
        normalise_country(_frame("Germany", "Narnia", "Atlantis", "Narnia"))


def test_row_order_and_count_preserved() -> None:
    raw = _frame("Japan", None, "USA", "Japan", "Peru")
    out = normalise_country(raw)
    assert out.get_column("run_accession").to_list() == raw.get_column("run_accession").to_list()
    assert out.get_column("country_iso3").to_list() == ["JPN", "unknown", "USA", "JPN", "PER"]


def test_countries_csv_integrity() -> None:
    text = files("pipeline").joinpath("vocab", "countries.csv").read_text(encoding="utf-8")
    rows = list(csv.DictReader(text.splitlines()))
    iso3s = [row["iso3"] for row in rows]
    assert len(iso3s) == len(set(iso3s))
    assert len(rows) >= 249  # every ISO 3166-1 country
    assert all(len(code) == 3 and code.isupper() for code in iso3s)
    assert {row["continent"] for row in rows} == set(CONTINENTS)
    names = [row["name"] for row in rows]
    assert len(names) == len(set(names))


def test_aliases_point_to_known_countries() -> None:
    text = files("pipeline").joinpath("vocab", "country_aliases.csv").read_text(encoding="utf-8")
    known = set(countries())
    for row in csv.DictReader(text.splitlines()):
        assert row["iso3"] in known, row
        assert lookup_iso3(row["alias"]) == row["iso3"]


def test_countries_lookup() -> None:
    assert countries_lookup(["SWE", "unknown", "DEU", "SWE"]) == [
        {"iso3": "DEU", "name": "Germany", "continent": "Europe"},
        {"iso3": "SWE", "name": "Sweden", "continent": "Europe"},
    ]


def test_countries_lookup_rejects_unknown_code() -> None:
    with pytest.raises(ValueError, match="XXX"):
        countries_lookup(["XXX"])


def test_all_empty_input() -> None:
    out = normalise_country(_frame(None, "", " "))
    assert set(out.get_column("country_iso3")) == {"unknown"}
    assert set(out.get_column("country")) == {"unknown"}
