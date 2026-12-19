"""Data completeness report (Markdown) for a metadata CSV.

Fill rate per contract column (known vs unknown), top values per categorical column,
numeric summaries and the normalisation summary (values coerced to ``unknown`` / null).
Reports built from real data stay local: the default output ``data/processed/`` is
git-ignored.
"""

from __future__ import annotations

from datetime import UTC, datetime
from pathlib import Path

import polars as pl

from pipeline.build import REPO_ROOT, build_samples
from pipeline.columns import COLUMN_META
from pipeline.normalise import normalise_core, summarise_normalisation
from pipeline.schema import CONTRACT_COLUMNS, UNKNOWN

DEFAULT_REPORT = REPO_ROOT / "data" / "processed" / "report.md"
TOP_N = 10


def _pct(part: int, total: int) -> str:
    return f"{100 * part / total:.1f}%" if total else "n/a"


def _cell(value: object) -> str:
    """Escape a value for a Markdown table cell."""
    return str(value).replace("|", "\\|").replace("\n", " ")


def _known(samples: pl.DataFrame, name: str) -> int:
    column = samples.get_column(name)
    if CONTRACT_COLUMNS[name] == "cat":
        return int((column != UNKNOWN).sum())
    return samples.height - column.null_count()


def _fill_rate(samples: pl.DataFrame) -> list[str]:
    total = samples.height
    lines = [
        "## Fill rate",
        "",
        "Known = not `unknown` (cat) / not null (num, text, id).",
        "",
        "| Column | Label | Kind | Known | Unknown | Known % |",
        "| --- | --- | --- | ---: | ---: | ---: |",
    ]
    for name, kind in CONTRACT_COLUMNS.items():
        known = _known(samples, name)
        label = COLUMN_META[name].label
        lines.append(
            f"| `{name}` | {label} | {kind} | {known} | {total - known} | {_pct(known, total)} |"
        )
    return lines


def _top_values(samples: pl.DataFrame) -> list[str]:
    total = samples.height
    lines = ["## Top values (categorical columns)", ""]
    for name, kind in CONTRACT_COLUMNS.items():
        if kind != "cat":
            continue
        counts = (
            samples.get_column(name)
            .value_counts(sort=True, name="n")
            .sort(["n", name], descending=[True, False])
        )
        lines += [
            f"### `{name}` ({counts.height} distinct)",
            "",
            "| Value | Count | % |",
            "| --- | ---: | ---: |",
        ]
        for value, n in counts.head(TOP_N).iter_rows():
            lines.append(f"| {_cell(value)} | {n} | {_pct(n, total)} |")
        if counts.height > TOP_N:
            rest = int(counts.get_column("n").slice(TOP_N).sum())
            lines.append(
                f"| *other ({counts.height - TOP_N} values)* | {rest} | {_pct(rest, total)} |"
            )
        lines.append("")
    return lines


def _fmt(value: object) -> str:
    if value is None:
        return "n/a"
    if isinstance(value, float):
        if value.is_integer() and abs(value) < 1e6:
            return str(int(value))
        return f"{value:.6g}" if abs(value) < 1e6 else f"{value:.4g}"
    return str(value)


def _numeric(samples: pl.DataFrame) -> list[str]:
    lines = [
        "## Numeric columns",
        "",
        "| Column | Unit | Known | Min | Median | Mean | Max |",
        "| --- | --- | ---: | ---: | ---: | ---: | ---: |",
    ]
    for name, kind in CONTRACT_COLUMNS.items():
        if kind != "num":
            continue
        column = samples.get_column(name).cast(pl.Float64)  # uniform min/median/mean/max
        unit = COLUMN_META[name].unit or ""
        lines.append(
            f"| `{name}` | {unit} | {samples.height - column.null_count()} | "
            f"{_fmt(column.min())} | {_fmt(column.median())} | {_fmt(column.mean())} | "
            f"{_fmt(column.max())} |"
        )
    return lines


def _normalisation(raw: pl.DataFrame) -> list[str]:
    summary = summarise_normalisation(raw, normalise_core(raw))
    lines = [
        "## Normalisation warnings",
        "",
        "Values present in the input that were lost during normalisation: unrecognised "
        "categorical values (→ `unknown`) and unparseable or implausible numbers (→ null).",
        "",
        "| Column | Coerced to | Rows |",
        "| --- | --- | ---: |",
    ]
    rows = [(c, "unknown", n) for c, n in summary.coerced_to_unknown.items() if n] + [
        (c, "null", n) for c, n in summary.coerced_to_null.items() if n
    ]
    if not rows:
        lines.append("| *none* | | 0 |")
    for column, target, n in sorted(rows, key=lambda r: (-r[2], r[0])):
        lines.append(f"| `{column}` | {target} | {n} |")
    return lines


def build_report(raw: pl.DataFrame, *, source: str, created_at: datetime | None = None) -> str:
    """Markdown completeness report for a raw (validated) metadata frame."""
    samples = build_samples(raw)
    stamp = (created_at or datetime.now(UTC)).astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
    header = [
        "# gutMAP metadata report",
        "",
        f"- Source: `{source}`",
        f"- Created: {stamp}",
        f"- Rows: {samples.height}",
        f"- Studies: {samples.get_column('study_accession').n_unique()}",
        "",
    ]
    sections = [_fill_rate(samples), _top_values(samples), _numeric(samples), _normalisation(raw)]
    body: list[str] = []
    for section in sections:
        body += [*section, ""]
    return "\n".join(header + body).rstrip() + "\n"


def write_report(raw: pl.DataFrame, out: str | Path, *, source: str) -> Path:
    path = Path(out)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(build_report(raw, source=source), encoding="utf-8")
    return path
