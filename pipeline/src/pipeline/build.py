"""Build the dashboard data files (``docs/data/output-schema.md``).

:func:`build_samples` composes the normalisation steps into the contract table;
:func:`write_dashboard_data` writes ``samples.parquet``, the JSON lookups
``summary.json`` and ``landing.json``.
"""

from __future__ import annotations

import json
from datetime import UTC, date, datetime
from pathlib import Path
from typing import Any, Literal

import polars as pl
import pyarrow.parquet as pq  # type: ignore[import-untyped]

from pipeline.columns import columns_json
from pipeline.countries import countries_lookup, normalise_country
from pipeline.health import health_lookup, normalise_health
from pipeline.landing import landing_json
from pipeline.normalise import normalise_core
from pipeline.schema import CONTRACT_COLUMNS, SCHEMA_VERSION, validate_samples
from pipeline.summary import summary_json

Source = Literal["synthetic", "real"]

REPO_ROOT = Path(__file__).resolve().parents[3]
DEFAULT_INPUT = REPO_ROOT / "data" / "synthetic" / "metadata_synthetic.csv"
DEFAULT_OUT = REPO_ROOT / "site" / "public" / "data"

FILES = {
    "samples": "samples.parquet",
    "countries": "countries.json",
    "health": "health.json",
    "columns": "columns.json",
    "summary": "summary.json",
    "landing": "landing.json",
}

_GEO_HEALTH_COLUMNS = (
    "country",
    "country_iso3",
    "continent",
    "health_status_raw",
    "health_label",
    "health_group",
)


def build_samples(raw: pl.DataFrame) -> pl.DataFrame:
    """Normalise a raw (validated, all-Utf8) frame into the validated contract table.

    One row per input row, same order, exactly the contract columns in contract order.
    """
    core = normalise_core(raw)
    extra = normalise_health(normalise_country(raw)).select("run_accession", *_GEO_HEALTH_COLUMNS)
    if core.height != raw.height or extra.height != raw.height:
        raise AssertionError("normalisation changed the row count")
    if not core.get_column("run_accession").equals(
        extra.get_column("run_accession").str.strip_chars()
    ):
        raise AssertionError("normalisation changed the row order")
    samples = pl.concat([core, extra.drop("run_accession")], how="horizontal").select(
        list(CONTRACT_COLUMNS)
    )
    return validate_samples(samples)


def default_data_version(source: Source, today: date | None = None) -> str:
    return f"{source}-{(today or date.today()).isoformat()}"


def _write_json(path: Path, content: Any, *, compact: bool = False) -> None:
    text = (
        json.dumps(content, ensure_ascii=False, separators=(",", ":"))
        if compact
        else json.dumps(content, ensure_ascii=False, indent=2)
    )
    path.write_text(text + "\n", encoding="utf-8")


def write_dashboard_data(
    samples: pl.DataFrame,
    out_dir: str | Path,
    *,
    data_version: str,
    source: Source,
    created_at: datetime | None = None,
) -> dict[str, Any]:
    """Write ``samples.parquet`` (snappy, dictionary-encoded) and the JSON lookups.

    Returns the manifest that was written to ``manifest.json``.
    """
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    # Snappy: hyparquet in the browser cannot read zstd without an extra codec.
    pq.write_table(
        samples.to_arrow(),
        out / FILES["samples"],
        compression="snappy",
        use_dictionary=True,
    )
    _write_json(
        out / FILES["countries"],
        countries_lookup(samples.get_column("country_iso3").unique().to_list()),
    )
    _write_json(out / FILES["health"], health_lookup())
    _write_json(out / FILES["columns"], columns_json())
    _write_json(
        out / FILES["summary"], summary_json(samples, data_version=data_version, source=source)
    )
    _write_json(
        out / FILES["landing"],
        landing_json(samples, data_version=data_version, source=source),
        compact=True,
    )
    stamp = (created_at or datetime.now(UTC)).astimezone(UTC).replace(microsecond=0)
    manifest: dict[str, Any] = {
        "schema_version": SCHEMA_VERSION,
        "data_version": data_version,
        "source": source,
        "created_at": stamp.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "row_count": samples.height,
        "files": dict(FILES),
    }
    _write_json(out / "manifest.json", manifest)
    return manifest
