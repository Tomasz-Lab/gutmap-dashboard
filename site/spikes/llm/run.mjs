// Drives the bench pages in Chromium (WebGPU) with Playwright and writes $SPIKE_OUT/results/*.json.
//
//   node run.mjs webllm Qwen2.5-1.5B-Instruct-q4f16_1-MLC [--unconstrained] [--fresh] [--headed]
//   node run.mjs transformers onnx-community/Qwen2.5-0.5B-Instruct [--device=wasm] [--dtype=q4]
//
// The browser profile in $SPIKE_OUT/profile keeps the model cache between runs: --fresh deletes it first
// (cold load = download + compile), otherwise the load is warm (from Cache Storage / IndexedDB).
import { build } from 'esbuild'
import { createServer } from 'node:http'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { extname, join, normalize } from 'node:path'
import { chromium } from 'playwright'

const here = import.meta.dirname
// browser profile (model cache) and results live outside the repo
const out = process.env.SPIKE_OUT ?? join(tmpdir(), 'gutmap-llm-spike')
const dataDir = join(here, '../../public/data')
const [runtime, model, ...flags] = process.argv.slice(2)
const flag = (name) => flags.find((f) => f.startsWith(`--${name}`))
const value = (name, fallback) => flag(name)?.split('=')[1] ?? fallback

await build({
  entryPoints: [join(here, `${runtime}-bench.js`), join(here, 'webllm.worker.js')],
  bundle: true,
  format: 'esm',
  outdir: join(here, 'dist'),
  logLevel: 'warning',
})

const types = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
  '.mjs': 'text/javascript',
}
const server = createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname))
  const file = path.startsWith('/data/')
    ? join(dataDir, path.slice(6))
    : join(here, path === '/' ? 'index.html' : path)
  try {
    const body = await readFile(file)
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' })
    res.end(body)
  } catch {
    res.writeHead(404).end()
  }
})
await new Promise((ok) => server.listen(4711, '127.0.0.1', ok))

const profile = join(out, 'profile')
if (flag('fresh')) await rm(profile, { recursive: true, force: true })
const context = await chromium.launchPersistentContext(profile, {
  channel: value('channel', 'chrome'), // installed Google Chrome
  headless: !flag('headed'),
  args: ['--enable-unsafe-webgpu', '--enable-features=WebGPU', '--ignore-gpu-blocklist'],
})
// bytes fetched per host (the model download on a --fresh run)
const fetched = {}
context.on('requestfinished', async (req) => {
  const host = new URL(req.url()).host
  if (host.startsWith('127.0.0.1')) return
  const { responseBodySize } = await req.sizes().catch(() => ({ responseBodySize: 0 }))
  fetched[host] = (fetched[host] ?? 0) + responseBodySize
})
const page = await context.newPage()
page.on('console', (m) => console.log('[page]', m.text()))
const t0 = Date.now()
await page.goto(`http://127.0.0.1:4711/?runtime=${runtime}`)
await page.waitForFunction(() => window.benchReady)
const result = await page.evaluate((cfg) => window.bench(cfg), {
  model,
  constrained: !flag('unconstrained'),
  device: value('device', 'webgpu'),
  dtype: value('dtype', 'q4f16'),
  cases: !flag('load-only'),
  format: value('format', 'patch'),
  hints: Boolean(flag('hints')),
  probeReuse: Boolean(flag('probe-reuse')),
})
result.wallMs = Date.now() - t0
result.fresh = Boolean(flag('fresh'))
result.fetchedMB = Object.fromEntries(
  Object.entries(fetched).map(([h, b]) => [h, Math.round(b / 1e5) / 10]),
)
if (result.rows) {
  const n = result.rows.length
  const ms = result.rows.map((r) => r.ms).sort((a, b) => a - b)
  const avg = (k) => result.rows.reduce((s, r) => s + (r[k] ?? 0), 0) / n
  result.summary = {
    n,
    valid: result.rows.filter((r) => r.valid).length,
    exact: result.rows.filter((r) => r.exact).length,
    medianMs: ms[Math.floor(n / 2)],
    p90Ms: ms[Math.floor(n * 0.9)],
    avgCompletionTokens: Math.round(avg('completionTokens')),
    avgPromptTokens: Math.round(avg('promptTokens')),
    avgDecodeTps: Math.round(avg('decodeTps')),
    avgPrefillTps: Math.round(avg('prefillTps')),
  }
}
console.log(JSON.stringify({ ...result, rows: undefined }))
await mkdir(join(out, 'results'), { recursive: true })
const name = `${runtime}-${model.replaceAll('/', '_')}-${flags.join('').replaceAll(/[-=]+/g, '_') || 'default'}.json`
await writeFile(join(out, 'results', name), JSON.stringify(result, null, 2))
await context.close()
server.close()
