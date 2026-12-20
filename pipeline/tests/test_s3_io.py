"""Pipeline input from ``s3://`` and publishing to S3 (issue #58), against moto."""

from __future__ import annotations

import http.client
import io
import json
import shutil
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import polars as pl
import pytest

from pipeline.__main__ import main
from pipeline.build import DEFAULT_INPUT, build_samples, write_dashboard_data
from pipeline.raw import read_raw
from pipeline.s3 import IMMUTABLE, NO_CACHE, local_input, normalise_prefix, publish
from pipeline.s3local import METADATA_KEY, build_and_publish, seed_metadata, setup_bucket

BUCKET = "gutmap-test"
VERSION_FILES = (
    "samples.parquet",
    "countries.json",
    "health.json",
    "columns.json",
    "summary.json",
    "landing.json",
    "manifest.json",
)


@pytest.fixture(scope="module")
def built(tmp_path_factory: pytest.TempPathFactory) -> Path:
    out = tmp_path_factory.mktemp("data")
    write_dashboard_data(
        build_samples(read_raw(DEFAULT_INPUT)),
        out,
        data_version="synthetic-test",
        source="synthetic",
    )
    return out


@pytest.fixture
def bucket(s3_client: Any) -> Any:
    setup_bucket(s3_client, BUCKET)
    seed_metadata(s3_client, BUCKET)
    return s3_client


def _get_json(s3: Any, key: str) -> Any:
    return json.loads(s3.get_object(Bucket=BUCKET, Key=key)["Body"].read())


def test_local_input_passes_paths_through(tmp_path: Path) -> None:
    with local_input(tmp_path / "x.csv") as path:
        assert path == tmp_path / "x.csv"


def test_local_input_downloads_and_cleans_up(bucket: Any) -> None:
    with local_input(f"s3://{BUCKET}/{METADATA_KEY}") as path:
        assert path.name == "metadata.csv"
        assert path.read_bytes() == DEFAULT_INPUT.read_bytes()
    assert not path.exists()


def test_build_from_s3_input(
    bucket: Any, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    uri = f"s3://{BUCKET}/{METADATA_KEY}"
    assert main(["build", "--input", uri, "--out", str(tmp_path), "--data-version", "v1"]) == 0
    manifest = json.loads((tmp_path / "manifest.json").read_text())
    assert manifest["row_count"] == 5000
    assert pl.read_parquet(tmp_path / "samples.parquet").height == 5000
    assert "wrote 5000 rows (v1" in capsys.readouterr().out


def test_report_from_s3_input(bucket: Any, tmp_path: Path) -> None:
    out = tmp_path / "report.md"
    assert main(["report", "--input", f"s3://{BUCKET}/{METADATA_KEY}", "--out", str(out)]) == 0
    assert "metadata.csv" in out.read_text()


def test_publish_round_trip(bucket: Any, built: Path) -> None:
    manifest = publish(built, BUCKET)

    local = json.loads((built / "manifest.json").read_text())
    assert manifest == local
    keys = {
        o["Key"] for o in bucket.list_objects_v2(Bucket=BUCKET, Prefix="dashboard/")["Contents"]
    }
    assert keys == {f"dashboard/synthetic-test/{f}" for f in VERSION_FILES} | {
        "dashboard/current.json"
    }
    for name in VERSION_FILES:
        key = f"dashboard/synthetic-test/{name}"
        head = bucket.head_object(Bucket=BUCKET, Key=key)
        assert head["CacheControl"] == IMMUTABLE
        expected = (
            "application/vnd.apache.parquet" if name.endswith(".parquet") else "application/json"
        )
        assert head["ContentType"] == expected
        if name != "manifest.json":
            body = bucket.get_object(Bucket=BUCKET, Key=key)["Body"].read()
            assert body == (built / name).read_bytes()
    current = bucket.head_object(Bucket=BUCKET, Key="dashboard/current.json")
    assert current["CacheControl"] == NO_CACHE
    assert current["ContentType"] == "application/json"
    assert _get_json(bucket, "dashboard/current.json") == local
    assert _get_json(bucket, "dashboard/synthetic-test/manifest.json") == local


def test_publish_data_version_override_and_prefix(bucket: Any, built: Path) -> None:
    manifest = publish(built, BUCKET, prefix="/site/data", data_version="2026-12-19.1")

    assert manifest["data_version"] == "2026-12-19.1"
    assert _get_json(bucket, "site/data/current.json")["data_version"] == "2026-12-19.1"
    version_manifest = _get_json(bucket, "site/data/2026-12-19.1/manifest.json")
    assert version_manifest["data_version"] == "2026-12-19.1"
    bucket.head_object(Bucket=BUCKET, Key="site/data/2026-12-19.1/samples.parquet")


def test_publish_versions_are_immutable(bucket: Any, built: Path) -> None:
    publish(built, BUCKET)
    with pytest.raises(FileExistsError, match="immutable"):
        publish(built, BUCKET)
    publish(built, BUCKET, overwrite=True)
    publish(built, BUCKET, data_version="next")
    assert _get_json(bucket, "dashboard/current.json")["data_version"] == "next"


@pytest.mark.parametrize("version", ["a/b", "has space", "..", "ü"])
def test_publish_rejects_unsafe_versions(bucket: Any, built: Path, version: str) -> None:
    with pytest.raises(ValueError, match="data_version"):
        publish(built, BUCKET, data_version=version, prefix="x/")
    assert "Contents" not in bucket.list_objects_v2(Bucket=BUCKET, Prefix="x/")


def test_publish_rejects_unsafe_version_from_manifest(
    bucket: Any, built: Path, tmp_path: Path
) -> None:
    data = shutil.copytree(built, tmp_path / "data")
    manifest = json.loads((data / "manifest.json").read_text())
    (data / "manifest.json").write_text(json.dumps({**manifest, "data_version": ""}))
    with pytest.raises(ValueError, match="data_version"):
        publish(data, BUCKET)


def test_publish_requires_all_files(bucket: Any, built: Path, tmp_path: Path) -> None:
    data = shutil.copytree(built, tmp_path / "data")
    (data / "health.json").unlink()
    with pytest.raises(FileNotFoundError, match=r"health\.json"):
        publish(data, BUCKET)
    assert "Contents" not in bucket.list_objects_v2(Bucket=BUCKET, Prefix="dashboard/")


def test_normalise_prefix() -> None:
    assert normalise_prefix("dashboard") == "dashboard/"
    assert normalise_prefix("/dashboard/") == "dashboard/"
    assert normalise_prefix("") == ""


def test_publish_cli(bucket: Any, built: Path, capsys: pytest.CaptureFixture[str]) -> None:
    args = ["publish", "--data-dir", str(built), "--bucket", BUCKET, "--data-version", "cli"]
    assert main(args) == 0
    assert "published 5000 rows to s3://gutmap-test/dashboard/cli/" in capsys.readouterr().out
    assert _get_json(bucket, "dashboard/current.json")["data_version"] == "cli"


def test_publish_cli_bucket_from_env(
    bucket: Any, built: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("GUTMAP_BUCKET", BUCKET)
    assert main(["publish", "--data-dir", str(built)]) == 0
    bucket.head_object(Bucket=BUCKET, Key="dashboard/current.json")


def _http_get(endpoint: str, path: str) -> tuple[int, dict[str, str], bytes]:
    url = urlparse(endpoint)
    conn = http.client.HTTPConnection(url.hostname or "localhost", url.port)
    conn.request("GET", path, headers={"Origin": "http://localhost:4173"})
    res = conn.getresponse()
    return res.status, {k.lower(): v for k, v in res.getheaders()}, res.read()


def test_emulator_serves_what_the_site_loader_reads(moto_endpoint: str) -> None:
    """Upload, build from S3, publish, then read back anonymously like the site does:
    ``<prefix>current.json`` → ``<prefix><data_version>/<files>``."""
    from pipeline import s3

    client = s3.client()
    setup_bucket(client, BUCKET)
    manifest = build_and_publish(BUCKET, seed_metadata(client, BUCKET))

    status, headers, body = _http_get(moto_endpoint, f"/{BUCKET}/dashboard/current.json")
    assert status == 200
    assert headers["access-control-allow-origin"] == "http://localhost:4173"
    assert headers["cache-control"] == NO_CACHE
    current = json.loads(body)
    assert current == manifest
    assert current["row_count"] == 5000

    base = f"/{BUCKET}/dashboard/{current['data_version']}/"
    status, headers, body = _http_get(moto_endpoint, base + current["files"]["samples"])
    assert status == 200
    assert headers["cache-control"] == IMMUTABLE
    assert headers["access-control-allow-origin"] == "http://localhost:4173"
    assert pl.read_parquet(io.BytesIO(body)).height == 5000
    for name in ("countries", "health", "columns", "summary", "landing"):
        status, _, body = _http_get(moto_endpoint, base + current["files"][name])
        assert status == 200
        json.loads(body)
