"""Column metadata for ``columns.json`` (labels, groups, units, filter widget, visibility).

Defaults follow the filter and table lists in ``docs/spec.md``: only the fields the spec
lists as filters get a widget; the default table shows identity/credit columns plus the
main host and geography fields. Every other column stays available in the column picker.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

from pipeline.schema import CONTRACT_COLUMNS

Filter = Literal["checkbox", "multiselect", "range", "none"]
Group = Literal["identity", "geography", "host", "technical"]


@dataclass(frozen=True)
class ColumnMeta:
    label: str
    group: Group
    filter: Filter = "none"
    default_visible: bool = False
    unit: str | None = None


COLUMN_META: dict[str, ColumnMeta] = {
    # identity
    "run_accession": ColumnMeta("Run accession", "identity", default_visible=True),
    "sample_accession": ColumnMeta("Sample accession", "identity"),
    "experiment_accession": ColumnMeta("Experiment accession", "identity"),
    "study_accession": ColumnMeta(
        "Study (BioProject)", "identity", filter="multiselect", default_visible=True
    ),
    "dataset": ColumnMeta("Study", "identity", default_visible=True),
    "cohort": ColumnMeta("Cohort", "identity"),
    "paper_pmid": ColumnMeta("PMID", "identity", default_visible=True),
    "subject_id": ColumnMeta("Subject ID", "identity"),
    "timepoint": ColumnMeta("Timepoint", "identity"),
    "pub_year": ColumnMeta("Publication year", "identity"),
    # geography
    "country": ColumnMeta("Country", "geography", filter="multiselect", default_visible=True),
    "country_iso3": ColumnMeta("Country (ISO3)", "geography"),
    "continent": ColumnMeta("Continent", "geography", filter="multiselect"),
    # host
    "sex": ColumnMeta("Sex", "host", filter="checkbox", default_visible=True),
    "age_years": ColumnMeta("Age", "host", filter="range", default_visible=True, unit="years"),
    "age_raw": ColumnMeta("Age (raw)", "host"),
    "age_unit": ColumnMeta("Age unit (raw)", "host"),
    "age_category": ColumnMeta("Age category", "host"),
    "bmi": ColumnMeta("BMI", "host", filter="range", default_visible=True, unit="kg/m²"),
    "antibiotics": ColumnMeta("Antibiotics", "host", filter="checkbox", default_visible=True),
    "health_status_raw": ColumnMeta("Health status (raw)", "host"),
    "health_label": ColumnMeta("Health state", "host", filter="multiselect", default_visible=True),
    "health_group": ColumnMeta("Health group", "host"),
    "disease_subtype": ColumnMeta("Disease subtype", "host"),
    "diet": ColumnMeta("Diet", "host"),
    "smoker": ColumnMeta("Smoker", "host"),
    "ever_smoker": ColumnMeta("Ever smoker", "host"),
    "alcohol": ColumnMeta("Alcohol", "host"),
    "non_westernized": ColumnMeta("Non-westernized", "host"),
    "lifestyle": ColumnMeta("Lifestyle", "host"),
    "born_method": ColumnMeta("Birth method", "host"),
    "feeding_practice": ColumnMeta("Feeding practice", "host"),
    "premature": ColumnMeta("Premature", "host"),
    "gestational_age_weeks": ColumnMeta("Gestational age", "host", unit="weeks"),
    # technical
    "body_site": ColumnMeta("Body site", "technical"),
    "library_layout": ColumnMeta("Library layout", "technical"),
    "library_strategy": ColumnMeta("Library strategy", "technical"),
    "instrument_platform": ColumnMeta("Instrument platform", "technical"),
    "instrument_model": ColumnMeta("Instrument model", "technical"),
    "read_count": ColumnMeta(
        "Sequencing depth", "technical", filter="range", default_visible=True, unit="reads"
    ),
    "base_count": ColumnMeta("Bases", "technical", unit="bases"),
}


def columns_json() -> list[dict[str, object]]:
    """Content of ``columns.json``: one entry per contract column, in contract order."""
    missing = CONTRACT_COLUMNS.keys() - COLUMN_META.keys()
    extra = COLUMN_META.keys() - CONTRACT_COLUMNS.keys()
    if missing or extra:
        raise ValueError(f"COLUMN_META out of sync: missing {missing}, extra {extra}")
    rows: list[dict[str, object]] = []
    for name, kind in CONTRACT_COLUMNS.items():
        meta = COLUMN_META[name]
        row: dict[str, object] = {"name": name, "label": meta.label, "kind": kind}
        row["group"] = meta.group
        if meta.unit is not None:
            row["unit"] = meta.unit
        row["filter"] = meta.filter
        row["default_visible"] = meta.default_visible
        rows.append(row)
    return rows
