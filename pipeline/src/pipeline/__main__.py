"""Command line entry point: ``python -m pipeline``."""

from __future__ import annotations

import argparse
from collections.abc import Sequence
from pathlib import Path

from pipeline import __version__


def build_parser() -> argparse.ArgumentParser:
    from pipeline.build import DEFAULT_INPUT, DEFAULT_OUT

    parser = argparse.ArgumentParser(
        prog="pipeline",
        description="Normalise, validate and export gutMAP sample metadata for the dashboard.",
    )
    parser.add_argument("--version", action="version", version=f"%(prog)s {__version__}")
    commands = parser.add_subparsers(dest="command", metavar="COMMAND")

    build = commands.add_parser(
        "build",
        help="build samples.parquet and the JSON lookups for the site",
        description="Build the dashboard data files (docs/data/output-schema.md).",
    )
    build.add_argument(
        "--input", type=Path, default=DEFAULT_INPUT, help="metadata CSV (default: %(default)s)"
    )
    build.add_argument(
        "--out", type=Path, default=DEFAULT_OUT, help="output directory (default: %(default)s)"
    )
    build.add_argument(
        "--data-version", default=None, help="data version (default: <source>-<today>)"
    )
    build.add_argument(
        "--source",
        choices=("synthetic", "real"),
        default="synthetic",
        help="where the input comes from (default: %(default)s)",
    )

    from pipeline.report import DEFAULT_REPORT

    report = commands.add_parser(
        "report",
        help="write a Markdown data completeness report",
        description="Fill rate, top values, numeric summaries and normalisation warnings.",
    )
    report.add_argument(
        "--input", type=Path, default=DEFAULT_INPUT, help="metadata CSV (default: %(default)s)"
    )
    report.add_argument(
        "--out", type=Path, default=DEFAULT_REPORT, help="report file (default: %(default)s)"
    )

    from pipeline.s3 import default_bucket
    from pipeline.s3local import DEFAULT_PORT

    s3_local = commands.add_parser(
        "s3-local",
        help="run a local S3 emulator (moto) with the synthetic data",
        description=(
            "Start moto on 127.0.0.1:PORT, create the bucket with CORS and a public-read "
            "dashboard/ prefix, upload the synthetic metadata, and serve until Ctrl-C. "
            "Development only; data is kept in memory."
        ),
    )
    s3_local.add_argument(
        "--port", type=int, default=DEFAULT_PORT, help="port (default: %(default)s)"
    )
    s3_local.add_argument(
        "--bucket",
        default=default_bucket(),
        help="bucket name (default: $GUTMAP_BUCKET or %(default)s)",
    )
    return parser


def _build(args: argparse.Namespace) -> int:
    from pipeline.build import build_samples, default_data_version, write_dashboard_data
    from pipeline.raw import read_raw

    samples = build_samples(read_raw(args.input))
    manifest = write_dashboard_data(
        samples,
        args.out,
        data_version=args.data_version or default_data_version(args.source),
        source=args.source,
    )
    size = sum(f.stat().st_size for f in Path(args.out).iterdir() if f.is_file())
    print(
        f"wrote {manifest['row_count']} rows ({manifest['data_version']}, "
        f"{size / 1e6:.2f} MB) to {args.out}"
    )
    return 0


def _report(args: argparse.Namespace) -> int:
    from pipeline.raw import read_raw
    from pipeline.report import write_report

    path = write_report(read_raw(args.input), args.out, source=Path(args.input).name)
    print(f"wrote report to {path}")
    return 0


def _s3_local(args: argparse.Namespace) -> int:
    from pipeline.s3local import run

    return run(args.port, args.bucket)


def main(argv: Sequence[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    if args.command == "build":
        return _build(args)
    if args.command == "report":
        return _report(args)
    if args.command == "s3-local":
        return _s3_local(args)
    parser.print_help()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
