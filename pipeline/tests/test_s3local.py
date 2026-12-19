from __future__ import annotations

import http.client
import json
import os
import threading
from typing import Any
from urllib.parse import urlparse

import pytest

from pipeline import s3
from pipeline.s3local import (
    DEFAULT_CORS_ORIGINS,
    METADATA_KEY,
    apply_local_env,
    run,
    seed_metadata,
    setup_bucket,
)

BUCKET = "gutmap-test"


def _request(
    endpoint: str, method: str, path: str, headers: dict[str, str] | None = None
) -> tuple[int, dict[str, str], bytes]:
    url = urlparse(endpoint)
    conn = http.client.HTTPConnection(url.hostname or "localhost", url.port)
    conn.request(method, path, headers=headers or {})
    res = conn.getresponse()
    body = res.read()
    return res.status, {k.lower(): v for k, v in res.getheaders()}, body


def test_parse_s3_uri() -> None:
    assert s3.parse_s3_uri("s3://bucket/a/b.csv") == ("bucket", "a/b.csv")
    assert s3.is_s3_uri("s3://bucket/key")
    assert not s3.is_s3_uri("data/synthetic/metadata_synthetic.csv")
    for bad in ("s3://bucket", "s3://bucket/", "http://bucket/key", "s3:///key"):
        with pytest.raises(ValueError, match="s3://bucket/key"):
            s3.parse_s3_uri(bad)


def test_default_bucket(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("GUTMAP_BUCKET", raising=False)
    assert s3.default_bucket() == "gutmap-dev"
    monkeypatch.setenv("GUTMAP_BUCKET", "other")
    assert s3.default_bucket() == "other"


def test_setup_bucket_and_seed(s3_client: Any) -> None:
    setup_bucket(s3_client, BUCKET)
    uri = seed_metadata(s3_client, BUCKET)

    assert uri == f"s3://{BUCKET}/{METADATA_KEY}"
    keys = [o["Key"] for o in s3_client.list_objects_v2(Bucket=BUCKET)["Contents"]]
    assert keys == [METADATA_KEY]
    head = s3_client.head_object(Bucket=BUCKET, Key=METADATA_KEY)
    assert head["ContentType"] == "text/csv"
    assert head["ContentLength"] > 0
    rules = s3_client.get_bucket_cors(Bucket=BUCKET)["CORSRules"]
    assert rules[0]["AllowedOrigins"] == list(DEFAULT_CORS_ORIGINS)
    assert rules[0]["AllowedMethods"] == ["GET", "HEAD"]
    policy = json.loads(s3_client.get_bucket_policy(Bucket=BUCKET)["Policy"])
    assert policy["Statement"][0]["Resource"] == f"arn:aws:s3:::{BUCKET}/dashboard/*"


def test_emulator_cors_and_public_read(moto_endpoint: str) -> None:
    client = s3.client()
    setup_bucket(client, BUCKET)
    seed_metadata(client, BUCKET)
    client.put_object(Bucket=BUCKET, Key="dashboard/current.json", Body=b"{}")
    dev = {"Origin": "http://localhost:5173"}

    # CORS preflight from the Vite dev origin.
    status, headers, _ = _request(
        moto_endpoint,
        "OPTIONS",
        f"/{BUCKET}/dashboard/current.json",
        {**dev, "Access-Control-Request-Method": "GET"},
    )
    assert status == 200
    assert headers["access-control-allow-origin"] == "http://localhost:5173"
    assert "GET" in headers["access-control-allow-methods"]

    # Anonymous GET on dashboard/ works and carries CORS headers.
    status, headers, body = _request(moto_endpoint, "GET", f"/{BUCKET}/dashboard/current.json", dev)
    assert (status, body) == (200, b"{}")
    assert headers["access-control-allow-origin"] == "http://localhost:5173"

    # Missing dashboard key is a 404 (not 403), metadata/ stays private.
    status, _, _ = _request(moto_endpoint, "GET", f"/{BUCKET}/dashboard/nothing.json")
    assert status == 404
    status, _, _ = _request(moto_endpoint, "GET", f"/{BUCKET}/{METADATA_KEY}")
    assert status == 403


def test_apply_local_env_keeps_existing_credentials(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("AWS_ENDPOINT_URL", "https://elsewhere.example")
    monkeypatch.setenv("AWS_ACCESS_KEY_ID", "mine")
    monkeypatch.delenv("AWS_SECRET_ACCESS_KEY", raising=False)
    apply_local_env("http://localhost:1234")
    assert os.environ["AWS_ENDPOINT_URL"] == "http://localhost:1234"
    assert os.environ["AWS_ACCESS_KEY_ID"] == "mine"
    assert os.environ["AWS_SECRET_ACCESS_KEY"] == "test"


def test_run_prepares_bucket_and_prints_config(
    aws_env: None, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setenv("AWS_ENDPOINT_URL", "unset-by-run")  # restored after the test
    stop = threading.Event()
    stop.set()  # return as soon as the bucket is ready

    assert run(0, "gutmap-run", stop=stop) == 0

    out = capsys.readouterr().out
    assert f"s3://gutmap-run/{METADATA_KEY}" in out
    assert "/gutmap-run/dashboard/" in out
    assert "VITE_DATA_URL=http://localhost:" in out
