# 0005. Visualisation: Apache ECharts for the map and all plots

- Status: accepted
- Date: 2026-12-18

## Context

The spec needs a country choropleth (log/linear scale, labels with counts, hover, click to toggle, zoom/pan, outlines for selected countries) and several histograms/bar charts that later act as filters (click, brush).

## Options considered

1. Plotly.js — familiar, but ~3.5 MB and slow re-renders.
2. MapLibre/deck.gl + a chart library — two libraries, more than a country choropleth needs.
3. Vega-Lite — declarative, slower for frequent updates.
4. Apache ECharts — one library for maps and charts, canvas rendering, tree-shakeable, built-in `visualMap` and brush.

## Decision

Use **Apache ECharts** (modular imports only) for the world map and all plots. Country geometry: **Natural Earth 110m** admin-0 countries (public domain), simplified GeoJSON shipped as a static asset and joined on ISO3 codes from the pipeline. One shared colour palette and chart theme, light and dark compatible.

## Consequences

- One charting API to learn and test.
- The pipeline must map every raw country name to ISO3; unmapped names fail the pipeline tests.
