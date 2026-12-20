// transformers.js bench: no grammar-constrained decoding, so the JSON is parsed from free text.
import { pipeline, env } from '@huggingface/transformers'
import { extractJson } from './cases.js'
import { loadVocab, runCases } from './bench-common.js'

env.allowLocalModels = false

window.bench = async ({
  model,
  device = 'webgpu',
  dtype = 'q4f16',
  cases = true,
  format = 'patch',
  hints = false,
}) => {
  const { vocab } = await loadVocab(format)
  const t0 = performance.now()
  const generator = await pipeline('text-generation', model, { device, dtype })
  const loadMs = performance.now() - t0
  const result = {
    runtime: 'transformers.js',
    model,
    device,
    dtype,
    format,
    hints,
    loadMs: Math.round(loadMs),
  }
  if (!cases) return result
  const ask = async (messages) => {
    const t = performance.now()
    const out = await generator(messages, {
      max_new_tokens: 200,
      do_sample: false,
      tokenizer_encode_kwargs: { enable_thinking: false }, // Qwen3 chat template
    })
    const ms = performance.now() - t
    const text = out[0].generated_text.at(-1).content
    const completionTokens = generator.tokenizer.encode(text).length
    return {
      text,
      patch: extractJson(text),
      completionTokens,
      decodeTps: (completionTokens / ms) * 1000,
    }
  }
  const tw = performance.now()
  await ask([{ role: 'user', content: 'Show samples from France' }])
  result.firstCallMs = Math.round(performance.now() - tw)
  result.rows = await runCases(vocab, ask, { format, hints }, (l) => console.log(l))
  await generator.dispose()
  return result
}
window.benchReady = true
