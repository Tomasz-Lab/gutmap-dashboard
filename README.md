# gutMAP dashboard

Interactive, static web dashboard for browsing and filtering the metadata of ~100,000 uniformly processed human gut metagenomes (gutMAP), ending in a sample ID list and metadata export (later: a ready-to-run download command for gutMAP outputs).

**Live:** https://tomasz-lab.github.io/gutmap-dashboard/ (synthetic data)

**Status:** v0.1.0 — filters, world map, plots, sample table and export, on synthetic demo data. See the [user guide](docs/user-guide.md) and the [roadmap](docs/roadmap.md).

## Documentation

- [User guide](docs/user-guide.md)
- [Specification](docs/spec.md)
- [Roadmap](docs/roadmap.md)
- [Research and stack choice](docs/research.md)
- [Architecture decision records](docs/adr/)
- [Architecture](docs/architecture.md)
- [Development guide](docs/development.md)
- [Dashboard data contract](docs/data/output-schema.md)
- [Changelog](CHANGELOG.md)

## Architecture in short

Python pipeline (uv, polars, pandera) → Parquet → fully static TypeScript/React app on GitHub Pages; filtering in a Web Worker, charts and map with ECharts. No backend.

## License

Apache-2.0
