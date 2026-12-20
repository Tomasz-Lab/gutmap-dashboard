# 0010. Serve the landing page at the root and the dashboard at `?view=explore`

- Status: accepted; the "Code loading" point is superseded by [0013](0013-load-the-dashboard-as-a-lazy-chunk.md)
- Date: 2026-12-20

## Context

Phase 7 adds a landing page (wordmark, headline numbers, interactive map, Start exploring button) in front of the dashboard. The site is a static single-page app on GitHub Pages (ADR 0002) under the base path `/gutmap-dashboard/`, with no router library and no server rewrites. Requirements:

- The landing is at the site root; the dashboard has its own URL that can be bookmarked and survives a reload.
- Shared filter links (`?v=1&…`, `docs/architecture.md` "Filters in the URL") keep opening the dashboard directly, including links made before the landing existed.
- Browser back from the dashboard returns to the landing; forward returns to the same filtered dashboard.
- The hero map and the Start exploring button open the dashboard (optionally filtered) without a full page load.
- The landing should not make the first view slower than it is today.

## Options considered

1. **Path route** (`/gutmap-dashboard/explore/`) — the nicest URL, but GitHub Pages has no rewrites: a reload or shared link to `/explore/` returns 404 unless we ship a `404.html` redirect hack or a second copy of `index.html`. Fragile, and every future route repeats the problem.
2. **Hash route** (`#/explore`) — works on any static host, but the filters already live in the query string, so the URL would be split in two places (`?v=1&sex=female#/explore`), and old shared links (query only) would still need a second rule. Hashes are also the natural place for in-page anchors.
3. **Query parameter** `?view=explore` — works on any static host; lives next to the filter parameters, so one parser decides the view; the filter codec (`replaceFilterParams`) already keeps parameters that are not its own, so `view=explore` survives every filter change; old links are a one-line rule (`v` present → dashboard).
4. **A router library** (React Router, TanStack Router) — more than we need for two views and a new dependency on the critical path.

Optional "skip intro next time" (localStorage):

- a) remember the choice and open the dashboard at the root;
- b) no setting: the dashboard URL itself (`?view=explore`) is the bookmark.

## Decision

Option 3, with no router library, and no "skip intro" setting (b).

- **Which view:** the dashboard when the query has `view=explore` **or** a `v` parameter (any shared filter link); otherwise the landing. Pure helper: `viewFromSearch()` in `site/src/features/landing/route.ts`.
- **Shared links:** on start, a link with `v` but without `view=explore` gets `view=explore` added in front with `history.replaceState` (no new history entry). So a reload after "Reset all" (which removes `v=1`) still shows the dashboard.
- **Opening the dashboard:** `openDashboard(filters?)` builds the URL with the existing filter codec (`?view=explore&v=1&country=DEU`) and `history.pushState`s it, so back returns to the landing. The hero map and the Start exploring button both use it.
- **The switch:** `Root` (in `App.tsx`; `Root.tsx` since ADR 0013) reads the view with `useSyncExternalStore` from `window.location` (subscribed to `popstate` and a `gutmap:navigate` event fired by `openDashboard`). The dashboard's `DashboardProvider` is mounted only in the dashboard view, so every entry (CTA, map click, back/forward, reload) reads its filters fresh from the URL and the URL sync never overwrites them with stale state.
- **Code loading:** the landing is a small lazy chunk; the dashboard stays in the entry chunk (it is the bulk of the initial JS and the lazy-chunk budget is 10 kB). Shared links therefore never download the landing, and the landing already has the dashboard code when the user clicks through.
- **Skip intro:** not implemented. Researchers who want to skip the landing bookmark `…/?view=explore`; a hidden per-browser setting would make the root URL behave differently for different people and complicate support. Can be revisited with a new ADR.

## Consequences

- Works unchanged on GitHub Pages, `vite preview`, local S3 setups and any other static host; no `404.html` tricks.
- Dashboard URLs gain a leading `view=explore` (`?view=explore&v=1&sex=female`). Old links keep working and are upgraded on first load.
- The landing preloads the dashboard's data in a shared engine client and hands it to the dashboard (#105, see "Landing preload" in `docs/architecture.md`).
- A third view (e.g. an "about" page) would add another `view` value, not a router.
- If the dashboard is later split into its own lazy chunk (to make the landing's first paint lighter), the bundle budget needs a dedicated group for it (`site/scripts/check-bundle-size.mjs`).
