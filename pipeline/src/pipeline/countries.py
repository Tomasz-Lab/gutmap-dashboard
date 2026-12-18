"""Map raw country strings to a display name, ISO 3166-1 alpha-3 code and continent.

The vocabulary is generic (every ISO 3166-1 country plus Kosovo), not derived from any
dataset. Display names follow Natural Earth admin-0 naming so they match the map geometry
(ADR 0005); the map itself joins on ISO3.
"""

from __future__ import annotations

import csv
import unicodedata
from collections.abc import Iterable
from dataclasses import dataclass
from functools import cache
from importlib.resources import files

import polars as pl
import pycountry

UNKNOWN = "unknown"
CONTINENTS = ("Africa", "Asia", "Europe", "North America", "South America", "Oceania")


@dataclass(frozen=True)
class Country:
    iso3: str
    name: str
    continent: str


def _read_vocab(filename: str) -> list[dict[str, str]]:
    text = files("pipeline").joinpath("vocab", filename).read_text(encoding="utf-8")
    return list(csv.DictReader(text.splitlines()))


def match_key(value: str) -> str:
    """Case-, accent- and whitespace-insensitive key used for matching."""
    decomposed = unicodedata.normalize("NFKD", value)
    ascii_only = "".join(ch for ch in decomposed if not unicodedata.combining(ch))
    return " ".join(ascii_only.casefold().split())


@cache
def countries() -> dict[str, Country]:
    """All countries in the vocabulary, keyed by ISO3."""
    result: dict[str, Country] = {}
    for row in _read_vocab("countries.csv"):
        country = Country(iso3=row["iso3"], name=row["name"], continent=row["continent"])
        if country.iso3 in result:
            raise ValueError(f"duplicate iso3 in countries.csv: {country.iso3}")
        if country.continent not in CONTINENTS:
            raise ValueError(f"invalid continent for {country.iso3}: {country.continent!r}")
        result[country.iso3] = country
    return result


@cache
def _index() -> dict[str, str]:
    """Match key -> ISO3, from display names, ISO names and codes, and aliases."""
    known = countries()
    candidates: list[tuple[str, str]] = []
    for country in known.values():
        candidates += [(country.name, country.iso3), (country.iso3, country.iso3)]
    for record in pycountry.countries:
        iso3 = str(record.alpha_3)
        for attr in ("name", "official_name", "common_name", "alpha_2"):
            value = getattr(record, attr, None)
            if value:
                candidates.append((str(value), iso3))
    candidates += [(row["alias"], row["iso3"]) for row in _read_vocab("country_aliases.csv")]

    index: dict[str, str] = {}
    for raw, iso3 in candidates:
        if iso3 not in known:
            raise ValueError(f"country vocabulary refers to unknown iso3 {iso3!r} ({raw!r})")
        key = match_key(raw)
        if index.setdefault(key, iso3) != iso3:
            raise ValueError(f"ambiguous country key {raw!r}: {index[key]} vs {iso3}")
    return index


def lookup_iso3(value: str | None) -> str | None:
    """ISO3 for a raw value, ``"unknown"`` for empty input, ``None`` if unmapped."""
    if value is None or not value.strip():
        return UNKNOWN
    return _index().get(match_key(value))


def normalise_country(raw: pl.DataFrame) -> pl.DataFrame:
    """Replace the raw ``country`` column with ``country``, ``country_iso3`` and ``continent``.

    Empty or missing values become ``unknown`` in all three columns. Any other value that
    is not in the vocabulary raises ``ValueError`` listing the unmapped values.
    """
    distinct = raw.get_column("country").cast(pl.String).unique().to_list()
    mapping = {value: lookup_iso3(value) for value in distinct}
    unmapped = sorted(str(v) for v, iso3 in mapping.items() if iso3 is None)
    if unmapped:
        raise ValueError(
            f"unmapped country values ({len(unmapped)}): {unmapped}. "
            "Add them to pipeline/src/pipeline/vocab/country_aliases.csv."
        )

    known = countries()
    keys = [v for v in mapping if v is not None]
    lookup = pl.DataFrame(
        {
            "country": keys,
            "country_iso3": [mapping[v] for v in keys],
        },
        schema={"country": pl.String, "country_iso3": pl.String},
    ).with_columns(
        pl.col("country_iso3")
        .replace_strict({c.iso3: c.name for c in known.values()}, default=UNKNOWN)
        .alias("_name"),
        pl.col("country_iso3")
        .replace_strict({c.iso3: c.continent for c in known.values()}, default=UNKNOWN)
        .alias("continent"),
    )
    return (
        raw.with_columns(pl.col("country").cast(pl.String))
        .join(lookup, on="country", how="left", maintain_order="left")
        .with_columns(
            pl.col("_name").fill_null(UNKNOWN).alias("country"),
            pl.col("country_iso3").fill_null(UNKNOWN),
            pl.col("continent").fill_null(UNKNOWN),
        )
        .drop("_name")
    )


def countries_lookup(iso3s: Iterable[str]) -> list[dict[str, str]]:
    """Rows for ``countries.json``: the given countries (``unknown`` skipped), sorted by name."""
    known = countries()
    wanted = {code for code in iso3s if code != UNKNOWN}
    missing = sorted(wanted - known.keys())
    if missing:
        raise ValueError(f"iso3 codes not in the country vocabulary: {missing}")
    rows = sorted((known[code] for code in wanted), key=lambda c: c.name)
    return [{"iso3": c.iso3, "name": c.name, "continent": c.continent} for c in rows]
