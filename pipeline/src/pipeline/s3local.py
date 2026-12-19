"""Local S3 emulator for development and tests (ADR 0008, issue #57).

``python -m pipeline s3-local`` starts a moto server on ``127.0.0.1:4566``, creates the bucket,
sets CORS and a public-read policy on ``dashboard/``, and uploads the synthetic metadata.
moto keeps everything in memory: stopping the server drops the data.

moto is a dev dependency, so it is imported only when the emulator is started.
"""

from __future__ import annotations

import contextlib
import json
import os
import tempfile
import threading
from collections.abc import Sequence
from pathlib import Path
from typing import TYPE_CHECKING, Any

from pipeline.build import DEFAULT_INPUT

if TYPE_CHECKING:
    from moto.server import ThreadedMotoServer

DEFAULT_PORT = 4566
DEFAULT_HOST = "127.0.0.1"
METADATA_KEY = "metadata/source/synthetic/metadata.csv"
DASHBOARD_PREFIX = "dashboard/"

# Vite dev server and `vite preview`. `*` is there so other local origins (127.0.0.1, another
# preview port) work too; it is for the emulator only. Real buckets list exact origins
# (the GitHub Pages origin), never `*`.
DEFAULT_CORS_ORIGINS: tuple[str, ...] = ("http://localhost:5173", "http://localhost:4173", "*")

# Dummy credentials so boto3 can sign requests to the emulator. Set only when unset.
LOCAL_AWS_ENV = {
    "AWS_ACCESS_KEY_ID": "test",
    "AWS_SECRET_ACCESS_KEY": "test",
    "AWS_DEFAULT_REGION": "us-east-1",
}


def endpoint_url(port: int = DEFAULT_PORT) -> str:
    return f"http://localhost:{port}"


def apply_local_env(endpoint: str) -> None:
    """Point boto3 at the emulator: endpoint always, dummy credentials if none are set."""
    os.environ["AWS_ENDPOINT_URL"] = endpoint
    for name, value in LOCAL_AWS_ENV.items():
        os.environ.setdefault(name, value)


def cors_rules(origins: Sequence[str] = DEFAULT_CORS_ORIGINS) -> dict[str, Any]:
    # One rule only: moto checks every rule and rejects the preflight if any rule's origins
    # do not match, so separate rules per origin would break.
    return {
        "CORSRules": [
            {
                "AllowedMethods": ["GET", "HEAD"],
                "AllowedOrigins": list(origins),
                "AllowedHeaders": ["*"],
                "ExposeHeaders": ["Content-Length", "Content-Type", "ETag"],
                "MaxAgeSeconds": 3000,
            }
        ]
    }


def public_read_policy(bucket: str, prefix: str = DASHBOARD_PREFIX) -> dict[str, Any]:
    """Anonymous read on ``<prefix>*`` only; ``metadata/`` stays private.

    ``s3:OptionsObject`` is a moto-only action (moto answers a CORS preflight on an existing
    object with 403 without it). Real AWS rejects it as malformed: this policy is for the
    emulator only, never for a real bucket.
    """
    return {
        "Version": "2012-10-17",
        "Statement": [
            {
                "Sid": "PublicReadDashboard",
                "Effect": "Allow",
                "Principal": "*",
                "Action": ["s3:GetObject", "s3:OptionsObject"],
                "Resource": f"arn:aws:s3:::{bucket}/{prefix}*",
            }
        ],
    }


def setup_bucket(s3: Any, bucket: str, origins: Sequence[str] = DEFAULT_CORS_ORIGINS) -> None:
    """Create the bucket, then CORS, then the public-read policy for ``dashboard/``."""
    s3.create_bucket(Bucket=bucket)
    s3.put_bucket_cors(Bucket=bucket, CORSConfiguration=cors_rules(origins))
    s3.put_bucket_policy(Bucket=bucket, Policy=json.dumps(public_read_policy(bucket)))


def seed_metadata(s3: Any, bucket: str, csv: Path = DEFAULT_INPUT) -> str:
    """Upload the synthetic metadata CSV; returns its ``s3://`` URI."""
    s3.upload_file(str(csv), bucket, METADATA_KEY, ExtraArgs={"ContentType": "text/csv"})
    return f"s3://{bucket}/{METADATA_KEY}"


def start_server(port: int = DEFAULT_PORT, host: str = DEFAULT_HOST) -> ThreadedMotoServer:
    """Start moto in a background thread (``port=0`` picks a free port)."""
    from moto.server import ThreadedMotoServer

    server = ThreadedMotoServer(ip_address=host, port=port, verbose=False)
    server.start()
    return server


def build_and_publish(bucket: str, metadata_uri: str) -> dict[str, Any]:
    """Build the dashboard data from ``metadata_uri`` and publish it to ``dashboard/``."""
    from pipeline import s3
    from pipeline.build import build_samples, default_data_version, write_dashboard_data
    from pipeline.raw import read_raw

    with s3.local_input(metadata_uri) as csv, tempfile.TemporaryDirectory() as out:
        write_dashboard_data(
            build_samples(read_raw(csv)),
            out,
            data_version=default_data_version("synthetic"),
            source="synthetic",
        )
        return s3.publish(out, bucket, prefix=DASHBOARD_PREFIX, overwrite=True)


def run(
    port: int, bucket: str, *, publish: bool = False, stop: threading.Event | None = None
) -> int:
    """Start the emulator, prepare the bucket and serve until Ctrl-C (or ``stop`` is set).

    With ``publish``, also build and publish the dashboard data so the site can read it.
    """
    from pipeline import s3 as s3mod

    server = start_server(port)
    endpoint = endpoint_url(server.get_host_and_port()[1])
    apply_local_env(endpoint)
    try:
        client = s3mod.client()
        setup_bucket(client, bucket)
        uri = seed_metadata(client, bucket)
        print(f"local S3 (moto) at {endpoint}, bucket {bucket}")
        print(f"  metadata: {uri}")
        if publish:
            manifest = build_and_publish(bucket, uri)
            print(
                f"  dashboard: s3://{bucket}/{DASHBOARD_PREFIX}{manifest['data_version']}/ "
                f"({manifest['row_count']} rows) + {DASHBOARD_PREFIX}current.json"
            )
        print("use it from another shell with:")
        print(f"  export AWS_ENDPOINT_URL={endpoint} GUTMAP_BUCKET={bucket}")
        print("  export " + " ".join(f"{k}={v}" for k, v in LOCAL_AWS_ENV.items()))
        print(f"  VITE_DATA_URL={endpoint}/{bucket}/{DASHBOARD_PREFIX}")
        print("press Ctrl-C to stop (data is kept in memory only)", flush=True)
        with contextlib.suppress(KeyboardInterrupt):
            (stop or threading.Event()).wait()
    finally:
        server.stop()
    return 0
