// @vitest-environment node
// Opt-in eval of a real model (issue #113); skipped unless VITE_ASK_EVAL_URL is set, so CI
// never runs it. Example with Ollama:
//   VITE_ASK_EVAL_URL=http://localhost:11434/v1 VITE_ASK_EVAL_MODEL=qwen2.5:1.5b \
//     pnpm -C site exec vitest run src/features/ask/eval/live.test.ts
// Optional: VITE_ASK_EVAL_SCHEMA=full|compact|none, VITE_ASK_EVAL_ONLY=<regex on case ids>.
import { describe, expect, it } from 'vitest'
import { syntheticVocabulary } from '../intent/__fixtures__/synthetic'
import { openAiCompatibleModel } from './baselineModel'
import questions from './questions.json'
import { formatReport, runEval, type EvalSet } from './runEval'

const env = import.meta.env
const url = env['VITE_ASK_EVAL_URL'] as string | undefined

describe.skipIf(!url)('Ask eval with a real model', () => {
  it('reports accuracy', { timeout: 4 * 60 * 60_000 }, async () => {
    const vocab = syntheticVocabulary()
    const schema =
      (env['VITE_ASK_EVAL_SCHEMA'] as 'full' | 'compact' | 'none' | undefined) ?? 'full'
    const model = openAiCompatibleModel(vocab, {
      url: url!,
      model: (env['VITE_ASK_EVAL_MODEL'] as string | undefined) ?? 'qwen2.5:1.5b',
      schema,
    })
    const only = env['VITE_ASK_EVAL_ONLY'] as string | undefined
    const started = performance.now()
    const report = await runEval(model, questions as unknown as EvalSet, vocab, {
      ...(only ? { include: (id: string) => new RegExp(only).test(id) } : {}),
    })
    const seconds = ((performance.now() - started) / 1000).toFixed(0)
    console.log(
      `model ${env['VITE_ASK_EVAL_MODEL']}, schema ${schema}, ${seconds} s\n${formatReport(report, 200)}`,
    )
    expect(report.cases.length).toBeGreaterThan(0)
  })
})
