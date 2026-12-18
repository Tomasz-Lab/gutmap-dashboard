"""Controlled vocabulary for the free-text ``health_status`` column.

``vocab/health.csv`` maps each raw value (case-insensitive, whitespace-trimmed) to a
canonical ``health_label`` and a ``health_group``. Groups are fixed here, in display order.
The rules are documented in ``docs/data/health-vocabulary.md``.
"""

from __future__ import annotations

import csv
from dataclasses import dataclass
from functools import cache
from importlib.resources import files

import polars as pl

UNKNOWN = "unknown"

#: Health groups in display order: (id, display label).
GROUPS: tuple[tuple[str, str], ...] = (
    ("healthy", "Healthy / control"),
    ("population", "Population-based (not screened)"),
    ("metabolic", "Metabolic & cardiovascular"),
    ("gi_ibd", "IBD, gastrointestinal & liver"),
    ("infection", "Infection"),
    ("cancer", "Cancer & precancerous lesions"),
    ("neurological", "Neurological & psychiatric"),
    ("infant_preterm", "Infant / preterm"),
    ("other_disease", "Other disease"),
    (UNKNOWN, "Unknown"),
)
GROUP_IDS = frozenset(group_id for group_id, _ in GROUPS)


@dataclass(frozen=True)
class HealthTerm:
    label: str
    group: str


def match_key(value: str) -> str:
    """Case- and whitespace-insensitive key used for matching raw values."""
    return " ".join(value.casefold().split())


@cache
def vocabulary() -> dict[str, HealthTerm]:
    """Raw match key -> canonical term, validated on load."""
    text = files("pipeline").joinpath("vocab", "health.csv").read_text(encoding="utf-8")
    result: dict[str, HealthTerm] = {}
    group_of_label: dict[str, str] = {UNKNOWN: UNKNOWN}
    for row in csv.DictReader(text.splitlines()):
        key, term = match_key(row["raw"]), HealthTerm(label=row["label"], group=row["group"])
        if not key or not term.label:
            raise ValueError(f"empty raw value or label in health.csv: {row}")
        if term.group not in GROUP_IDS:
            raise ValueError(f"unknown health group {term.group!r} for {row['raw']!r}")
        if key in result:
            raise ValueError(f"duplicate raw value in health.csv: {row['raw']!r}")
        if group_of_label.setdefault(term.label, term.group) != term.group:
            raise ValueError(f"label {term.label!r} is assigned to more than one group")
        result[key] = term
    return result


def normalise_health(raw: pl.DataFrame) -> pl.DataFrame:
    """Replace raw ``health_status`` with ``health_status_raw``, ``health_label``, ``health_group``.

    ``health_status_raw`` keeps the original value (null if empty). Empty or missing values
    get label and group ``unknown``. Any other value not in the vocabulary raises
    ``ValueError`` listing the unmapped values.
    """
    vocab = vocabulary()
    column = raw.get_column("health_status").cast(pl.String)
    distinct = [v for v in column.unique().to_list() if v is not None and v.strip()]
    unmapped = sorted(v for v in distinct if match_key(v) not in vocab)
    if unmapped:
        raise ValueError(
            f"unmapped health_status values ({len(unmapped)}): {unmapped}. "
            "Add them to pipeline/src/pipeline/vocab/health.csv and "
            "docs/data/health-vocabulary.md."
        )
    labels = {v: vocab[match_key(v)].label for v in distinct}
    groups = {v: vocab[match_key(v)].group for v in distinct}
    raw_value = (
        pl.when(pl.col("health_status").str.strip_chars() == "")
        .then(None)
        .otherwise(pl.col("health_status"))
    )
    return (
        raw.with_columns(pl.col("health_status").cast(pl.String))
        .with_columns(
            raw_value.alias("health_status_raw"),
            pl.col("health_status")
            .replace_strict(labels, default=UNKNOWN, return_dtype=pl.String)
            .alias("health_label"),
            pl.col("health_status")
            .replace_strict(groups, default=UNKNOWN, return_dtype=pl.String)
            .alias("health_group"),
        )
        .drop("health_status")
    )


def health_lookup() -> dict[str, list[dict[str, str]]]:
    """Content of ``health.json``: ordered groups and every label with its group."""
    labels: dict[str, str] = {}
    for term in vocabulary().values():
        labels.setdefault(term.label, term.group)
    labels[UNKNOWN] = UNKNOWN
    order = {group_id: i for i, (group_id, _) in enumerate(GROUPS)}
    rows = sorted(labels.items(), key=lambda item: (order[item[1]], item[0].casefold()))
    return {
        "groups": [{"id": group_id, "label": label} for group_id, label in GROUPS],
        "labels": [{"label": label, "group": group} for label, group in rows],
    }
