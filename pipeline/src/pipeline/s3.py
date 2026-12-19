"""S3 access for the pipeline (ADR 0008).

Everything is configured through the standard AWS environment, so the same code talks to the
local moto emulator (``AWS_ENDPOINT_URL=http://localhost:4566``), LocalStack or real AWS:

- ``AWS_ENDPOINT_URL``: S3 endpoint; unset means real AWS.
- ``AWS_ACCESS_KEY_ID`` / ``AWS_SECRET_ACCESS_KEY`` / ``AWS_DEFAULT_REGION``: credentials and
  region (dummy values for the emulator, never committed).
- ``GUTMAP_BUCKET``: default bucket for the CLI commands.
"""

from __future__ import annotations

import json
import os
import re
import tempfile
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path, PurePosixPath
from typing import Any
from urllib.parse import urlparse

import boto3
from botocore.exceptions import ClientError

DEFAULT_BUCKET = "gutmap-dev"
BUCKET_ENV = "GUTMAP_BUCKET"


def default_bucket() -> str:
    """Bucket from ``GUTMAP_BUCKET``, else ``gutmap-dev``."""
    return os.environ.get(BUCKET_ENV) or DEFAULT_BUCKET


def client() -> Any:
    """An S3 client. boto3 reads ``AWS_ENDPOINT_URL`` and the credentials from the env."""
    return boto3.client("s3")


def is_s3_uri(value: str) -> bool:
    return value.startswith("s3://")


def parse_s3_uri(uri: str) -> tuple[str, str]:
    """Split ``s3://bucket/key`` into ``(bucket, key)``."""
    parsed = urlparse(uri)
    key = parsed.path.lstrip("/")
    if parsed.scheme != "s3" or not parsed.netloc or not key:
        raise ValueError(f"not an s3://bucket/key URI: {uri}")
    return parsed.netloc, key


def download(uri: str, dest: Path) -> Path:
    """Download ``s3://bucket/key`` to the file ``dest``."""
    bucket, key = parse_s3_uri(uri)
    dest.parent.mkdir(parents=True, exist_ok=True)
    client().download_file(bucket, key, str(dest))
    return dest


@contextmanager
def local_input(value: str | Path) -> Iterator[Path]:
    """A local path for ``value``: the path itself, or an ``s3://`` object downloaded to a
    temporary file that is removed afterwards."""
    if not is_s3_uri(str(value)):
        yield Path(value)
        return
    name = PurePosixPath(parse_s3_uri(str(value))[1]).name
    with tempfile.TemporaryDirectory(prefix="gutmap-input-") as tmp:
        yield download(str(value), Path(tmp) / name)


# --- publishing the dashboard data (docs/data/output-schema.md, ADR 0008) ---

IMMUTABLE = "public, max-age=31536000, immutable"
NO_CACHE = "no-cache"
DEFAULT_PREFIX = "dashboard/"
CONTENT_TYPES = {".json": "application/json", ".parquet": "application/vnd.apache.parquet"}
# The site requests `<prefix>${encodeURIComponent(data_version)}/`: keep versions URL-safe so
# the encoded form equals the S3 key.
_SAFE_NAME = re.compile(r"^[A-Za-z0-9._-]+$")


def _check_name(value: str, what: str) -> str:
    if not _SAFE_NAME.match(value) or value in {".", ".."}:
        raise ValueError(f"{what} must match [A-Za-z0-9._-]+, got {value!r}")
    return value


def normalise_prefix(prefix: str) -> str:
    """``dashboard`` → ``dashboard/``; empty stays empty (bucket root)."""
    prefix = prefix.strip("/")
    return f"{prefix}/" if prefix else ""


def _exists(s3: Any, bucket: str, key: str) -> bool:
    try:
        s3.head_object(Bucket=bucket, Key=key)
    except ClientError as err:
        if err.response.get("Error", {}).get("Code") in {"404", "NoSuchKey", "NotFound"}:
            return False
        raise
    return True


def publish(
    data_dir: str | Path,
    bucket: str,
    *,
    prefix: str = DEFAULT_PREFIX,
    data_version: str | None = None,
    overwrite: bool = False,
) -> dict[str, Any]:
    """Upload a built data directory to ``<prefix><data_version>/``, then ``<prefix>current.json``.

    Versioned files are immutable (one-year cache), so an existing version is not replaced
    unless ``overwrite`` is set. ``current.json`` (no-cache) is written last, so readers never
    see a pointer to a half-uploaded version. Returns the published manifest.
    """
    src = Path(data_dir)
    manifest: dict[str, Any] = json.loads((src / "manifest.json").read_text(encoding="utf-8"))
    version = _check_name(data_version or str(manifest.get("data_version") or ""), "data_version")
    manifest["data_version"] = version
    files = [_check_name(str(name), "file name") for name in manifest["files"].values()]
    missing = [name for name in files if not (src / name).is_file()]
    if missing:
        raise FileNotFoundError(f"{src} is missing {', '.join(missing)}")

    prefix = normalise_prefix(prefix)
    version_prefix = f"{prefix}{version}/"
    s3 = client()
    if not overwrite and _exists(s3, bucket, f"{version_prefix}manifest.json"):
        raise FileExistsError(
            f"s3://{bucket}/{version_prefix} already exists; versions are immutable "
            "(use a new --data-version, or --overwrite)"
        )

    for name in files:
        s3.upload_file(
            str(src / name),
            bucket,
            f"{version_prefix}{name}",
            ExtraArgs={
                "ContentType": CONTENT_TYPES.get(Path(name).suffix, "application/octet-stream"),
                "CacheControl": IMMUTABLE,
            },
        )
    body = (json.dumps(manifest, indent=2, ensure_ascii=False) + "\n").encode("utf-8")
    s3.put_object(
        Bucket=bucket,
        Key=f"{version_prefix}manifest.json",
        Body=body,
        ContentType="application/json",
        CacheControl=IMMUTABLE,
    )
    s3.put_object(
        Bucket=bucket,
        Key=f"{prefix}current.json",
        Body=body,
        ContentType="application/json",
        CacheControl=NO_CACHE,
    )
    return manifest
