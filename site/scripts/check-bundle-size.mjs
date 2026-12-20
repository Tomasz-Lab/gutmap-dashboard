#!/usr/bin/env node
// Bundle-size budget (issue #19). Run after `pnpm build`:
//   node site/scripts/check-bundle-size.mjs [distDir]
// Prints the gzip size of every budget group and exits 1 when one is over budget.
// Budgets are the measured gzip size + ~15% headroom, rounded up. Raise a budget only on
// purpose (and say why in the PR); sizes are in kB = 1000 bytes, like Vite reports them.
import { readFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { gzipSync } from 'node:zlib'

const BUDGETS_KB = {
  // Entry chunk + everything index.html loads up front (scripts and modulepreloads). Lowered
  // from 100 when both views became lazy chunks (#106): the entry is React + the view switch.
  initialJs: 81,
  // Web Worker (hyparquet + filter engine).
  worker: 27,
  // Lazy ECharts chunk.
  charts: 240,
  // Lazy landing page (ADR 0011): sample-atlas Canvas engine + React chrome, no dependencies.
  landing: 22,
  // Lazy dashboard view (#106): App.tsx and every dashboard feature (ECharts stays separate).
  dashboard: 22,
  // Lazy Ask panel (#116), loaded on the first click on Ask: panel UI + the intent language
  // (vocabulary, synonyms, validator, schema, hints, describe). ~11 kB measured. The fake model
  // and the real model's runtime (#115, its own worker) are separate chunks.
  ask: 13,
  // Any other lazy JS chunk, each.
  otherLazyChunk: 10,
  // All CSS together. Raised from 8 for the landing's own stylesheet (~3.5 kB gzip, a
  // separate lazy file: the dashboard does not load it), then from 12 for the Ask panel's
  // (~0.7 kB, lazy) and the Ask toggle (~0.2 kB, in the dashboard stylesheet).
  css: 13,
}

const distDir = resolve(process.argv[2] ?? new URL('../dist', import.meta.url).pathname)
const assetsDir = join(distDir, 'assets')

const gzipKb = (file) => gzipSync(readFileSync(join(assetsDir, file)), { level: 9 }).length / 1000

const html = readFileSync(join(distDir, 'index.html'), 'utf8')
const initialFiles = new Set(
  [...html.matchAll(/<(?:script|link)[^>]+(?:src|href)="[^"]*\/assets\/([^"]+\.js)"/g)].map(
    (m) => m[1],
  ),
)
if (initialFiles.size === 0) {
  console.error(`No entry script found in ${join(distDir, 'index.html')}`)
  process.exit(1)
}

const files = readdirSync(assetsDir)
const js = files.filter((f) => f.endsWith('.js'))
const css = files.filter((f) => f.endsWith('.css'))
const isWorker = (f) => /\.worker-[^/]+\.js$/.test(f)
const isCharts = (f) => /^charts-[^/]+\.js$/.test(f)
const isLanding = (f) => /^Landing-[^/]+\.js$/.test(f)
const isDashboard = (f) => /^App-[^/]+\.js$/.test(f)
const isAsk = (f) => /^AskPanel-[^/]+\.js$/.test(f)

/** @type {{ name: string, files: string[], budget: number }[]} */
const groups = [
  { name: 'initial JS', files: [...initialFiles], budget: BUDGETS_KB.initialJs },
  { name: 'worker', files: js.filter(isWorker), budget: BUDGETS_KB.worker },
  { name: 'charts (lazy)', files: js.filter(isCharts), budget: BUDGETS_KB.charts },
  { name: 'landing (lazy)', files: js.filter(isLanding), budget: BUDGETS_KB.landing },
  { name: 'dashboard (lazy)', files: js.filter(isDashboard), budget: BUDGETS_KB.dashboard },
  { name: 'ask (lazy)', files: js.filter(isAsk), budget: BUDGETS_KB.ask },
  ...js
    .filter(
      (f) =>
        !initialFiles.has(f) &&
        !isWorker(f) &&
        !isCharts(f) &&
        !isLanding(f) &&
        !isDashboard(f) &&
        !isAsk(f),
    )
    .map((f) => ({ name: `lazy ${f}`, files: [f], budget: BUDGETS_KB.otherLazyChunk })),
  { name: 'CSS', files: css, budget: BUDGETS_KB.css },
]

let failed = false
const rows = groups.map(({ name, files: groupFiles, budget }) => {
  if (groupFiles.length === 0 && name !== 'CSS') {
    failed = true
    return { group: name, 'gzip kB': '-', 'budget kB': budget, status: 'MISSING' }
  }
  const size = groupFiles.reduce((sum, f) => sum + gzipKb(f), 0)
  const over = size > budget
  if (over) failed = true
  return {
    group: name,
    'gzip kB': size.toFixed(2),
    'budget kB': budget,
    status: over ? 'OVER BUDGET' : 'ok',
  }
})

console.table(rows)
if (failed) {
  console.error('Bundle-size budget exceeded (see site/scripts/check-bundle-size.mjs).')
  process.exit(1)
}
console.log('Bundle sizes within budget.')
