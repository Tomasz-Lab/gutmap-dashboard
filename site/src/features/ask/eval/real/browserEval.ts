// Runs the Ask eval with the real in-browser model (issues #115, #117), inside a browser page:
// the same worker, protocol, prompt and validator as the app. Driven by `run.mjs` (local only:
// it needs WebGPU and downloads the model). Not part of the site build.
import { syntheticVocabulary } from '../../intent/__fixtures__/synthetic'
import { ASK_MODELS, type AskModelId } from '../../llm/config'
import { createWebLlmModel } from '../../llm/webllmModel'
import { toEvalModel } from '../fromAskModel'
import { isHoldout } from '../holdout'
import questions from '../questions.json'
import { formatReport, runEval, type CaseResult, type EvalSet, type Score } from '../runEval'

export interface RealEvalOptions {
  modelId: AskModelId
  /** Regex on case ids (a quick subset). */
  only?: string
}

function score(cases: CaseResult[]): Score {
  const total = cases.length
  const exact = cases.filter((c) => c.exact).length
  const invalid = cases.filter((c) => c.invalid).length
  return { total, exact, invalid, exactRate: exact / total, invalidRate: invalid / total }
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b)
  return s.length ? s[Math.floor(s.length / 2)]! : 0
}

export async function run(options: RealEvalOptions) {
  if (!(options.modelId in ASK_MODELS)) throw new Error(`Unknown model ${options.modelId}`)
  const vocab = syntheticVocabulary()
  const model = await createWebLlmModel({ vocab, modelId: options.modelId })
  const status = model.status()
  if (status.state === 'unsupported') throw new Error(`Unsupported: ${status.message}`)
  const t0 = performance.now()
  let lastLog = 0
  await model.load(({ loadedBytes, totalBytes }) => {
    if (performance.now() - lastLog > 5000) {
      lastLog = performance.now()
      console.log(`load ${((100 * loadedBytes) / totalBytes).toFixed(0)}%`)
    }
  })
  const loadSeconds = (performance.now() - t0) / 1000
  console.log(`loaded in ${loadSeconds.toFixed(1)} s (cached before: ${status.cached})`)

  const base = toEvalModel(model, vocab)
  const latencies: number[] = []
  const timed: typeof base = async (...args) => {
    const start = performance.now()
    try {
      return await base(...args)
    } finally {
      latencies.push((performance.now() - start) / 1000)
    }
  }
  const only = options.only ? new RegExp(options.only) : null
  const report = await runEval(timed, questions as unknown as EvalSet, vocab, {
    ...(only ? { include: (id: string) => only.test(id) } : {}),
    onCase: (c) =>
      console.log(
        `${c.exact ? 'ok  ' : 'FAIL'} ${c.id} ${c.q}${c.exact ? '' : ` -> ${typeof c.output === 'string' ? c.output : JSON.stringify(c.output)}${c.errors.length ? ` [${c.errors.join('; ')}]` : ''}`}`,
      ),
  })
  const singles = report.cases.filter((c) => c.id.startsWith('s'))
  const turns = report.cases.filter((c) => c.id.startsWith('m'))
  const split = (cases: CaseResult[], holdout: boolean) =>
    score(cases.filter((c) => isHoldout(c.id) === holdout))
  const summary = {
    modelId: options.modelId,
    loadSeconds,
    medianSeconds: median(latencies),
    p90Seconds: [...latencies].sort((a, b) => a - b)[Math.floor(latencies.length * 0.9)] ?? 0,
    full: {
      single: report.single,
      turns: report.multiTurns,
      conversations: report.multiConversations,
    },
    tuning: { single: split(singles, false), turns: split(turns, false) },
    holdout: { single: split(singles, true), turns: split(turns, true) },
  }
  model.dispose()
  return { summary, text: formatReport(report, 200), report }
}
