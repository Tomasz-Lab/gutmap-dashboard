"""Guards that stop a bad vocabulary edit or a lossy normalisation step from shipping.

The real vocabularies are valid (other tests load them); these tests feed deliberately broken
vocabularies and normalisers to check that the pipeline fails loudly instead of silently
mis-mapping or dropping samples.
"""

from collections.abc import Iterator
from pathlib import Path

import polars as pl
import pytest

from pipeline import build, countries, health
from pipeline.normalise import normalise_core
from pipeline.raw import read_raw

SYNTHETIC = Path(__file__).resolve().parents[2] / "data" / "synthetic" / "metadata_synthetic.csv"


def _clear_caches() -> None:
    health.vocabulary.cache_clear()
    countries.countries.cache_clear()
    countries._index.cache_clear()


@pytest.fixture(autouse=True)
def fresh_vocabularies() -> Iterator[None]:
    """Start and end each test with empty caches so a fake vocabulary never leaks."""
    _clear_caches()
    yield
    _clear_caches()


class _FakeFile:
    def __init__(self, text: str) -> None:
        self._text = text

    def joinpath(self, *_parts: str) -> "_FakeFile":
        return self

    def read_text(self, encoding: str = "utf-8") -> str:
        return self._text


def _fake_health_csv(monkeypatch: pytest.MonkeyPatch, *rows: str) -> None:
    text = "\n".join(["raw,label,group", *rows])
    monkeypatch.setattr(health, "files", lambda _package: _FakeFile(text))


# --- health vocabulary -------------------------------------------------------------------


@pytest.mark.parametrize(
    ("rows", "message"),
    [
        (["  ,healthy,healthy"], "empty raw value or label"),
        (["healthy,,healthy"], "empty raw value or label"),
        (["healthy,healthy,wellness"], "unknown health group"),
        (["Healthy,healthy,healthy", "  healthy ,healthy,healthy"], "duplicate raw value"),
        (["crohn,Crohn disease,gi_ibd", "crohns,Crohn disease,metabolic"], "more than one group"),
    ],
)
def test_health_vocabulary_rejects_invalid_rows(
    monkeypatch: pytest.MonkeyPatch, rows: list[str], message: str
) -> None:
    _fake_health_csv(monkeypatch, *rows)
    with pytest.raises(ValueError, match=message):
        health.vocabulary()


def test_health_vocabulary_matches_case_and_whitespace_insensitively(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _fake_health_csv(monkeypatch, "Healthy  Control,healthy,healthy")
    assert health.vocabulary() == {"healthy control": health.HealthTerm("healthy", "healthy")}


# --- country vocabulary ------------------------------------------------------------------


def _fake_country_vocab(
    monkeypatch: pytest.MonkeyPatch,
    country_rows: list[dict[str, str]],
    alias_rows: list[dict[str, str]] | None = None,
) -> None:
    tables = {"countries.csv": country_rows, "country_aliases.csv": alias_rows or []}
    monkeypatch.setattr(countries, "_read_vocab", lambda filename: tables[filename])


def _all_iso_countries() -> list[dict[str, str]]:
    """The real country table, so pycountry entries in the index still resolve."""
    return [
        {"iso3": c.iso3, "name": c.name, "continent": c.continent}
        for c in countries.countries().values()
    ]


def test_country_vocabulary_rejects_duplicate_iso3(monkeypatch: pytest.MonkeyPatch) -> None:
    row = {"iso3": "POL", "name": "Poland", "continent": "Europe"}
    _fake_country_vocab(monkeypatch, [row, dict(row)])
    with pytest.raises(ValueError, match="duplicate iso3"):
        countries.countries()


def test_country_vocabulary_rejects_unknown_continent(monkeypatch: pytest.MonkeyPatch) -> None:
    _fake_country_vocab(monkeypatch, [{"iso3": "POL", "name": "Poland", "continent": "Eurasia"}])
    with pytest.raises(ValueError, match="invalid continent"):
        countries.countries()


def test_country_alias_must_point_to_a_known_country(monkeypatch: pytest.MonkeyPatch) -> None:
    rows = _all_iso_countries()
    _clear_caches()
    _fake_country_vocab(monkeypatch, rows, [{"alias": "Atlantis", "iso3": "ATL"}])
    with pytest.raises(ValueError, match="unknown iso3 'ATL'"):
        countries.lookup_iso3("Atlantis")


def test_country_alias_must_not_be_ambiguous(monkeypatch: pytest.MonkeyPatch) -> None:
    rows = _all_iso_countries()
    _clear_caches()
    # "Poland" is already POL's display name; an alias sending it elsewhere is ambiguous.
    _fake_country_vocab(monkeypatch, rows, [{"alias": "poland", "iso3": "DEU"}])
    with pytest.raises(ValueError, match="ambiguous country key"):
        countries.lookup_iso3("Poland")


# --- build: never drop or reorder rows ---------------------------------------------------


@pytest.fixture(scope="module")
def raw() -> pl.DataFrame:
    return read_raw(SYNTHETIC).head(50)


def test_build_fails_if_a_normaliser_drops_a_row(
    monkeypatch: pytest.MonkeyPatch, raw: pl.DataFrame
) -> None:
    monkeypatch.setattr(build, "normalise_core", lambda frame: normalise_core(frame).head(-1))
    with pytest.raises(AssertionError, match="row count"):
        build.build_samples(raw)


def test_build_fails_if_a_normaliser_reorders_rows(
    monkeypatch: pytest.MonkeyPatch, raw: pl.DataFrame
) -> None:
    monkeypatch.setattr(build, "normalise_core", lambda frame: normalise_core(frame).reverse())
    with pytest.raises(AssertionError, match="row order"):
        build.build_samples(raw)
