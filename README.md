# gutMAP dashboard

Interactive, static web dashboard for browsing and filtering the metadata of ~100,000 uniformly processed human gut metagenomes (gutMAP), ending in a sample ID list and metadata export (later: a ready-to-run download command for gutMAP outputs).

**Status:** planning done, Phase 0 next. See the [roadmap](docs/roadmap.md).

## Documentation
- [Specification](docs/spec.md)
- [Roadmap](docs/roadmap.md)
- [Research and stack choice](docs/research.md)
- [Architecture decision records](docs/adr/)
- [Development guide](docs/development.md)

## Architecture in short
Python pipeline (uv, polars, pandera) → Parquet → fully static TypeScript/React app on GitHub Pages; filtering in a Web Worker, charts and map with ECharts. No backend.

## License
Apache-2.0
