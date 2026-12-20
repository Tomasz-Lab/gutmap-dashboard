// WebLLM bench: window.bench({ model, constrained }) loads the model in a worker and runs the cases.
import { CreateWebWorkerMLCEngine, prebuiltAppConfig } from '@mlc-ai/web-llm'
import { extractJson, messagesFor, userMessage } from './cases.js'
import { loadVocab, runCases } from './bench-common.js'

window.bench = async ({
  model,
  constrained = true,
  cases = true,
  format = 'patch',
  hints = false,
  probeReuse = false,
}) => {
  const { vocab, schema } = await loadVocab(format)
  const adapter = await navigator.gpu?.requestAdapter()
  if (!adapter) throw new Error('no WebGPU adapter')
  const info = adapter.info ?? {}
  const t0 = performance.now()
  let lastProgress = ''
  const engine = await CreateWebWorkerMLCEngine(
    new Worker(new URL('./webllm.worker.js', import.meta.url), { type: 'module' }),
    model,
    { initProgressCallback: (p) => (lastProgress = p.text) },
  )
  const loadMs = performance.now() - t0
  const record = prebuiltAppConfig.model_list.find((m) => m.model_id === model)
  const result = {
    runtime: 'webllm',
    model,
    constrained,
    format,
    hints,
    loadMs: Math.round(loadMs),
    vramEstimateMB: record?.vram_required_MB,
    gpu: `${info.vendor} ${info.architecture}`,
    lastProgress,
  }
  if (!cases) {
    await engine.unload()
    return result
  }
  const isQwen3 = /qwen3/i.test(model)
  const ask = async (messages) => {
    const res = await engine.chat.completions.create({
      messages,
      temperature: 0,
      max_tokens: 200,
      ...(constrained
        ? { response_format: { type: 'json_object', schema: JSON.stringify(schema) } }
        : {}),
      ...(isQwen3 ? { extra_body: { enable_thinking: false } } : {}),
    })
    const text = res.choices[0].message.content ?? ''
    // Qwen3 / Qwen3.5 emit an empty <think></think> before the constrained JSON: strip it.
    const patch = extractJson(text)
    const x = res.usage?.extra ?? {}
    return {
      text,
      patch,
      promptTokens: res.usage?.prompt_tokens,
      completionTokens: res.usage?.completion_tokens,
      prefillTps: x.prefill_tokens_per_s,
      decodeTps: x.decode_tokens_per_s,
    }
  }
  // one warm-up call (compiles the grammar + shaders), not scored
  const tw = performance.now()
  await ask([{ role: 'user', content: 'Show samples from France' }])
  result.firstCallMs = Math.round(performance.now() - tw)
  if (probeReuse) {
    // One growing conversation: does the engine reuse the KV cache of the earlier turns?
    const msgs = messagesFor(vocab, { q: 'Samples from Germany' }, format)
    result.reuse = []
    for (const q of ['now only men', 'only those over 40', 'add France too']) {
      const t = performance.now()
      const out = await ask(msgs)
      result.reuse.push({ ms: Math.round(performance.now() - t), promptTokens: out.promptTokens })
      msgs.push({
        role: 'assistant',
        content: out.text.replace(/<think>[\s\S]*?<\/think>/, '').trim(),
      })
      msgs.push({ role: 'user', content: userMessage({}, q) })
    }
  }
  result.rows = await runCases(vocab, ask, { format, hints }, (l) => console.log(l))
  await engine.unload()
  return result
}
window.benchReady = true
