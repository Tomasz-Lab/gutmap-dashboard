# 0008. S3 as the data store, emulated locally with moto

- Status: accepted
- Date: 2026-12-18

## Context

The gutMAP outputs (taxonomic profiles, gene tables, MAGs) will live in AWS S3, and the dashboard's download command must point at them. The project owner also prefers the real metadata to live in S3 rather than in git. We want to build and test everything against a local S3 first and later switch to real AWS by configuration only.

LocalStack was the first idea, but since March 2026 its single image requires an account and auth token, and the free plan has no CI credits ([LocalStack blog](https://blog.localstack.cloud/localstack-single-image-next-steps/)). The project only needs S3.

## Options considered

1. LocalStack (auth token, free tier without CI usage, needs Docker).
2. MinIO (S3-compatible server, Docker; upstream moved to source-only distribution).
3. **moto** in server mode (`moto_server`, MIT, pure Python): a real HTTP S3 endpoint, installs with `uv`, no Docker or account, also usable in-process in pytest.

## Decision

- **Storage:** S3 is the single home of the real data. Git keeps only the synthetic dataset (`data/synthetic/`), which tests and CI need.
- **Local and CI emulation:** `moto[server]` as a uv dev dependency. `uv run python -m pipeline s3-local` (or `moto_server -p 4566`) starts the endpoint at `http://localhost:4566`, creates the bucket, sets CORS, and uploads the synthetic data. Everything talks to S3 through standard config (`AWS_ENDPOINT_URL`, bucket name), so LocalStack or real AWS can replace moto without code changes.
- **Bucket layout (proposal, to be confirmed with the data team):**
  ```
  s3://<bucket>/
    metadata/source/<date>/metadata.csv       private: pipeline input
    dashboard/<data-version>/samples.parquet  public-read, immutable, long cache
    dashboard/<data-version>/*.json           lookups
    dashboard/current.json                    pointer to the live data version, short cache
    <outputs>/<run_accession>/…               gutMAP outputs (taxonomy, genes, MAGs), layout from the data team
  ```
- **Pipeline:** reads its input from a path or `s3://` URI and can publish its outputs to `dashboard/<data-version>/`, then update `current.json`.
- **Site:** loads data from a configurable base URL (`VITE_DATA_URL`): the bundled synthetic data by default, the local emulator in development, the S3 (or CloudFront) URL in production. S3 must send CORS headers for the GitHub Pages origin.
- **Credentials:** none in the repo. Real AWS access from GitHub Actions uses OIDC role assumption, set up only when going live.

## Consequences

- The app stays static and free to host; only S3 storage and egress cost money, and they sit on the lab's AWS account. Egress should be estimated before going live (data file ~2–3 MB per visit, cached).
- Developers need no Docker or cloud account to work on S3 features.
- Going live on AWS is a separate, owner-approved step (bucket, public-read policy for `dashboard/`, CORS, OIDC role, optional CloudFront).
