// Re-scores stored results ($SPIKE_OUT/results/*.json) from the raw model text with the current cases.js.
import { readdir, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { applyOutput, CASES, extractJson, score } from './cases.js'

const dir =
  process.argv[2] ?? join(process.env.SPIKE_OUT ?? join(tmpdir(), 'gutmap-llm-spike'), 'results')
for (const f of (await readdir(dir)).filter((f) => f.endsWith('.json')).sort()) {
  const res = JSON.parse(await readFile(join(dir, f), 'utf8'))
  if (!res.rows) continue
  let valid = 0
  let exact = 0
  const failed = []
  for (const row of res.rows) {
    const c = CASES.find((x) => x.id === row.id)
    const patch = extractJson(row.text)
    if (patch) valid++
    const s = score(
      patch ? applyOutput(c.state ?? {}, patch, res.format ?? 'patch') : (c.state ?? {}),
      c.expect,
    )
    if (patch && s.exact) exact++
    else failed.push(row.id)
  }
  console.log(`${f}: valid ${valid}/${res.rows.length}, exact ${exact}/${res.rows.length}`)
  console.log(`  failed: ${failed.join(', ')}`)
}
