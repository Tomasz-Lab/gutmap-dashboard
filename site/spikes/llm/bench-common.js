// Shared bench loop: loads the lookups, runs every case through `ask` and scores it.
import { applyOutput, buildVocab, CASES, messagesFor, schemaFor, score } from './cases.js'

export async function loadVocab(format = 'patch') {
  const get = (f) => fetch(`/data/${f}`).then((r) => r.json())
  const [countries, health] = await Promise.all([get('countries.json'), get('health.json')])
  const vocab = buildVocab({ countries, health })
  return { vocab, schema: schemaFor(vocab, format) }
}

/** `ask(messages) -> { text, patch|null, promptTokens, completionTokens, prefillTps, decodeTps }` */
export async function runCases(
  vocab,
  ask,
  { format = 'patch', hints = false } = {},
  log = () => {},
) {
  const rows = []
  for (const c of CASES) {
    const t0 = performance.now()
    let out
    try {
      out = await ask(messagesFor(vocab, c, format, hints))
    } catch (e) {
      out = { text: String(e), patch: null }
    }
    const ms = performance.now() - t0
    const got = out.patch ? applyOutput(c.state ?? {}, out.patch, format) : (c.state ?? {})
    const s = score(got, c.expect)
    const row = {
      id: c.id,
      ms: Math.round(ms),
      valid: out.patch !== null,
      exact: out.patch !== null && s.exact,
      wrong: s.wrong,
      promptTokens: out.promptTokens,
      completionTokens: out.completionTokens,
      prefillTps: out.prefillTps,
      decodeTps: out.decodeTps,
      text: out.text,
    }
    rows.push(row)
    log(`${row.exact ? 'OK ' : 'BAD'} ${c.id} ${row.ms}ms ${out.text}`)
  }
  return rows
}
