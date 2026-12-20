# 0013. Load the dashboard as a lazy chunk

- Status: proposed (supersedes the "Code loading" point of [0010](0010-landing-page-route-with-a-query-parameter.md))
- Date: 2026-12-20

## Context

ADR 0010 kept the dashboard in the entry chunk, so the landing would already have its code when the user clicks through. Profiling the landing for issue #106 (production build, Lighthouse 12, synthetic data) showed what that costs: evaluating the entry ran the dashboard's module-level `import()`s (`MapPanel`, `PlotsSection`), so every landing visit downloaded ECharts (~210 kB gzip), the map geometry and the plot code before its first paint, and the entry chunk alone took most of the main-thread script time. Mobile Lighthouse performance was 86 (LCP 3.8 s).

## Options considered

1. Keep the dashboard in the entry and move its prefetches into effects. Removes the ECharts download, but the landing still parses and evaluates the whole dashboard (~19 kB gzip) on every visit.
2. Make both views lazy chunks; the landing warms the dashboard chunk when the page is idle. The entry is React plus the view switch; a direct dashboard link costs one more chunk request.

## Decision

Option 2.

- `site/src/Root.tsx` renders the landing or the dashboard, both `lazy`; `site/src/viewChunks.ts` loads each chunk once. `main.tsx` loads the current view's chunk before the first render, and a loaded chunk is handed to `lazy` as a synchronous thenable, so React never commits the empty Suspense fallback first (which would also hold the view back for React's ~300 ms Suspense reveal throttle).
- The landing's idle preload (`whenIdle`, after `load`) starts the data load **and** the dashboard chunk (`prepareDashboard()` in `route.ts`). `openDashboard()` changes the URL at once and starts the View Transition as soon as the chunk is there (at once after the preload), so the transition never captures an empty frame.
- The bundle-size check has a `dashboard (lazy)` group (`App-*.js`, 22 kB) and the initial-JS budget went from 100 to 81 kB.

## Consequences

- The landing's first load is the entry (~70 kB gzip), the landing chunk and its data; ECharts and the dashboard follow at idle, so they are usually cached before the click.
- A direct dashboard link (`?view=explore`, shared filter links) loads the entry and then the dashboard chunk; its first paint is about one request later than before (Lighthouse desktop on the dashboard: unchanged within noise).
- If the user clicks before the idle preload finished, the switch waits for the chunk (typically a few tens of ms) before animating.
