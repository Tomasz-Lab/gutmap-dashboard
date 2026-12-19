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
        "--input",
        default=str(DEFAULT_INPUT),
        help="metadata CSV, a path or s3://bucket/key (default: %(default)s)",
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
        "--input",
        default=str(DEFAULT_INPUT),
        help="metadata CSV, a path or s3://bucket/key (default: %(default)s)",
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
    s3_local.add_argument(
        "--publish",
        action="store_true",
        help="also build the dashboard data from the uploaded CSV and publish it to dashboard/",
    )

    from pipeline.s3 import DEFAULT_PREFIX

    publish = commands.add_parser(
        "publish",
        help="upload built dashboard data to S3 and point current.json at it",
        description=(
            "Upload the files listed in DATA_DIR/manifest.json to s3://BUCKET/PREFIX<version>/ "
            "(immutable cache), then write PREFIXcurrent.json (no-cache). The endpoint and "
            "credentials come from the AWS env (AWS_ENDPOINT_URL for the local emulator)."
        ),
    )
    publish.add_argument(
        "--data-dir", type=Path, default=DEFAULT_OUT, help="built data (default: %(default)s)"
    )
    publish.add_argument(
        "--bucket",
        default=default_bucket(),
        help="bucket name (default: $GUTMAP_BUCKET or %(default)s)",
    )
    publish.add_argument(
        "--prefix", default=DEFAULT_PREFIX, help="key prefix (default: %(default)s)"
    )
    publish.add_argument(
        "--data-version",
        default=None,
        help="version folder (default: data_version from manifest.json)",
    )
    publish.add_argument(
        "--overwrite", action="store_true", help="replace an existing version (not immutable)"
    )
    return parser


def _build(args: argparse.Namespace) -> int:
    from pipeline.build import build_samples, default_data_version, write_dashboard_data
    from pipeline.raw import read_raw
    from pipeline.s3 import local_input

    with local_input(args.input) as path:
        samples = build_samples(read_raw(path))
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
    from pipeline.s3 import local_input

    with local_input(args.input) as src:
        path = write_report(read_raw(src), args.out, source=src.name)
    print(f"wrote report to {path}")
    return 0


def _s3_local(args: argparse.Namespace) -> int:
    from pipeline.s3local import run

    return run(args.port, args.bucket, publish=args.publish)


def _publish(args: argparse.Namespace) -> int:
    from pipeline.s3 import normalise_prefix, publish

    manifest = publish(
        args.data_dir,
        args.bucket,
        prefix=args.prefix,
        data_version=args.data_version,
        overwrite=args.overwrite,
    )
    prefix = normalise_prefix(args.prefix)
    print(
        f"published {manifest['row_count']} rows to "
        f"s3://{args.bucket}/{prefix}{manifest['data_version']}/ and {prefix}current.json"
    )
    return 0


def main(argv: Sequence[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    if args.command == "build":
        return _build(args)
    if args.command == "report":
        return _report(args)
    if args.command == "s3-local":
        return _s3_local(args)
    if args.command == "publish":
        return _publish(args)
    parser.print_help()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
