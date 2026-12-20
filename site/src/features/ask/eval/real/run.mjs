#!/usr/bin/env node
// Real-model Ask eval (issues #115, #117): serves the site with Vite, opens installed Google
// Chrome (WebGPU) with a persistent profile outside the repo, and runs `browserEval.ts` there.
// Local only (CI has no GPU). The first run downloads the model (1–2.3 GB) into the profile.
//   node src/features/ask/eval/real/run.mjs [modelId] [--only=<regex>] [--headed]
// Env: ASK_EVAL_OUT (profile + results, default $TMPDIR/gutmap-ask-eval), ASK_EVAL_PORT (4995).
import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium } from '@playwright/test'
import { createServer } from 'vite'

const args = process.argv.slice(2)
const flag = (name) =>
  args
    .find((a) => a.startsWith(`--${name}=`))
    ?.split('=')
    .slice(1)
    .join('=')
const modelId = args.find((a) => !a.startsWith('--')) ?? 'Qwen3-4B-q4f16_1-MLC'
const only = flag('only')
const out = process.env.ASK_EVAL_OUT ?? join(tmpdir(), 'gutmap-ask-eval')
const port = Number(process.env.ASK_EVAL_PORT ?? 4995)
const root = resolve(new URL('../../../../..', import.meta.url).pathname)

mkdirSync(out, { recursive: true })
const server = await createServer({
  root,
  configFile: join(root, 'vite.config.ts'),
  // No HMR and no file watching: an edit in src/ must not reload the page mid-run.
  server: { port, strictPort: true, host: '127.0.0.1', hmr: false, watch: null },
  logLevel: 'warn',
})
await server.listen()
const base = `http://127.0.0.1:${port}/gutmap-dashboard/`

const context = await chromium.launchPersistentContext(join(out, 'profile'), {
  channel: 'chrome',
  headless: !args.includes('--headed'),
  args: ['--enable-unsafe-webgpu', '--enable-features=WebGPU', '--ignore-gpu-blocklist'],
})
try {
  const page = context.pages()[0] ?? (await context.newPage())
  page.on('console', (m) => console.log(`[page] ${m.text()}`))
  page.setDefaultTimeout(0)
  // Any page of the origin works; the eval module is imported straight from Vite.
  await page.goto(`${base}?view=none`)
  const result = await page.evaluate(
    async ({ path, options }) => (await import(path)).run(options),
    {
      path: '/gutmap-dashboard/src/features/ask/eval/real/browserEval.ts',
      options: { modelId, only },
    },
  )
  const stamp = new Date().toISOString().replaceAll(/[:.]/g, '-')
  const file = join(out, `eval-${modelId}-${stamp}.json`)
  writeFileSync(file, JSON.stringify(result, null, 2))
  console.log(result.text)
  console.log(JSON.stringify(result.summary, null, 2))
  console.log(`saved ${file}`)
} finally {
  await context.close()
  await server.close()
}
