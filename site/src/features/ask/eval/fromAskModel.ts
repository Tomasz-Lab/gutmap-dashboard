// Runs an Ask panel model (`model.ts`) through the eval harness (issues #113, #117): the
// request is built by the same `buildRequest` as the panel (history, current filters as
// operations, hints, schema), so the eval measures exactly what users get.
import type { FilterState } from '../../../engine'
import { buildRequest } from '../conversation'
import { buildIntentSchema, describeOps, validateIntent, type Vocabulary } from '../intent'
import type { AskModel as PanelModel } from '../model'
import type { AskModel as EvalModel } from './runEval'

/** The eval's `(question, state, history) => output` for a loaded panel model. */
export function toEvalModel(model: PanelModel, vocab: Vocabulary): EvalModel {
  const schema = buildIntentSchema(vocab)
  return async (question: string, state: FilterState, history) => {
    const turns = history.map((h) => {
      const output = typeof h.output === 'string' ? h.output : JSON.stringify(h.output)
      return {
        question: h.question,
        output,
        confirmation: describeOps(validateIntent(output, vocab).ops, vocab),
      }
    })
    return model.generate(buildRequest(question, turns, state, vocab, schema))
  }
}
