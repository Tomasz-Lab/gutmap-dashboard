"""Shared fixtures: S3 via moto, in-process (``mock_aws``) or as a threaded HTTP server."""

from __future__ import annotations

import http.client
from collections.abc import Iterator
from typing import Any

import pytest
from moto import mock_aws

from pipeline import s3
from pipeline.s3local import LOCAL_AWS_ENV, start_server


@pytest.fixture
def aws_env(monkeypatch: pytest.MonkeyPatch) -> None:
    """Dummy credentials, no endpoint override: nothing can reach real AWS."""
    monkeypatch.delenv("AWS_ENDPOINT_URL", raising=False)
    monkeypatch.delenv("AWS_PROFILE", raising=False)
    monkeypatch.delenv("AWS_SESSION_TOKEN", raising=False)
    for name, value in LOCAL_AWS_ENV.items():
        monkeypatch.setenv(name, value)


@pytest.fixture
def s3_client(aws_env: None) -> Iterator[Any]:
    """An S3 client backed by moto in-process (no HTTP)."""
    with mock_aws():
        yield s3.client()


@pytest.fixture
def moto_endpoint(aws_env: None, monkeypatch: pytest.MonkeyPatch) -> Iterator[str]:
    """A real moto HTTP server on a free port; ``AWS_ENDPOINT_URL`` points at it."""
    server = start_server(port=0)
    port = server.get_host_and_port()[1]
    endpoint = f"http://localhost:{port}"
    monkeypatch.setenv("AWS_ENDPOINT_URL", endpoint)
    try:
        yield endpoint
    finally:
        # Server-mode state is global: reset it so tests stay independent.
        conn = http.client.HTTPConnection("127.0.0.1", port)
        conn.request("POST", "/moto-api/reset")
        conn.getresponse().read()
        server.stop()
