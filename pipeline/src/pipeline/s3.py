"""S3 access for the pipeline (ADR 0008).

Everything is configured through the standard AWS environment, so the same code talks to the
local moto emulator (``AWS_ENDPOINT_URL=http://localhost:4566``), LocalStack or real AWS:

- ``AWS_ENDPOINT_URL``: S3 endpoint; unset means real AWS.
- ``AWS_ACCESS_KEY_ID`` / ``AWS_SECRET_ACCESS_KEY`` / ``AWS_DEFAULT_REGION``: credentials and
  region (dummy values for the emulator, never committed).
- ``GUTMAP_BUCKET``: default bucket for the CLI commands.
"""

from __future__ import annotations

import os
from typing import Any
from urllib.parse import urlparse

import boto3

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
