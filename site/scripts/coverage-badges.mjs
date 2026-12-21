#!/usr/bin/env node
// Coverage badges and summary (issue #168). No third-party coverage service: the deploy writes
// shields.io endpoint JSON files into the Pages site and the README points shields.io at them.
//
//   node site/scripts/coverage-badges.mjs --out site/dist/badges   # write badge JSON files
//   node site/scripts/coverage-badges.mjs --summary site            # Markdown table to stdout
//
// Inputs (paths from the repo root), produced by the coverage runs:
//   pipeline: coverage/pipeline/coverage.json   (`uv run pytest --cov --cov-report=json`)
//   site:     site/coverage/coverage-summary.json (`pnpm -C site coverage`)
// A missing or unreadable input never fails the script: its badge says "unknown".
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const PIPELINE_JSON = join(ROOT, 'coverage', 'pipeline', 'coverage.json')
const SITE_JSON = join(ROOT, 'site', 'coverage', 'coverage-summary.json')

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    return null
  }
}

/** Pipeline total (lines + branches, as coverage.py reports it), or null. */
export function pipelinePercent(json) {
  const pct = json?.totals?.percent_covered
  return typeof pct === 'number' && Number.isFinite(pct) ? pct : null
}

/** Site metrics from Vitest's json-summary, or null. */
export function siteMetrics(json) {
  const total = json?.total
  if (!total) return null
  const pick = (key) => (typeof total[key]?.pct === 'number' ? total[key].pct : null)
  const metrics = {
    lines: pick('lines'),
    statements: pick('statements'),
    branches: pick('branches'),
    functions: pick('functions'),
  }
  return metrics.lines === null ? null : metrics
}

export function colorFor(pct) {
  if (pct === null) return 'lightgrey'
  if (pct >= 90) return 'brightgreen'
  if (pct >= 80) return 'green'
  if (pct >= 70) return 'yellowgreen'
  if (pct >= 60) return 'yellow'
  if (pct >= 50) return 'orange'
  return 'red'
}

export function badge(label, pct) {
  return {
    schemaVersion: 1,
    label,
    message: pct === null ? 'unknown' : `${Math.floor(pct)}%`,
    color: colorFor(pct),
  }
}

function fmt(pct) {
  return pct === null ? 'n/a' : `${pct.toFixed(1)}%`
}

function main(argv) {
  const pipeline = pipelinePercent(readJson(PIPELINE_JSON))
  const site = siteMetrics(readJson(SITE_JSON))

  const outIndex = argv.indexOf('--out')
  if (outIndex !== -1) {
    const out = resolve(argv[outIndex + 1] ?? join(ROOT, 'site', 'dist', 'badges'))
    mkdirSync(out, { recursive: true })
    const files = {
      'coverage-pipeline.json': badge('pipeline coverage', pipeline),
      'coverage-site.json': badge('site coverage', site?.lines ?? null),
    }
    for (const [name, content] of Object.entries(files)) {
      writeFileSync(join(out, name), `${JSON.stringify(content)}\n`)
      console.log(`${name}: ${content.message}`)
    }
  }

  const summaryIndex = argv.indexOf('--summary')
  if (summaryIndex !== -1) {
    const which = argv[summaryIndex + 1]
    if (which === 'site') {
      console.log('### Site coverage (Vitest, v8)\n')
      console.log('| Lines | Statements | Branches | Functions |')
      console.log('| ---: | ---: | ---: | ---: |')
      console.log(
        site
          ? `| ${fmt(site.lines)} | ${fmt(site.statements)} | ${fmt(site.branches)} | ${fmt(site.functions)} |`
          : '| n/a | n/a | n/a | n/a |',
      )
      console.log('\nThresholds live in `site/vite.config.ts` (`test.coverage.thresholds`).')
    } else {
      console.log('### Pipeline coverage (pytest-cov, lines + branches)\n')
      console.log(`Total: **${fmt(pipeline)}**`)
    }
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2))
}
