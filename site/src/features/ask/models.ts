// Creates the Ask model of a kind (issues #115, #116). Part of the lazy Ask chunk; the fake and
// the real model each have their own small chunk, and the real model's runtime (WebLLM) its own
// worker chunk, created only on load.
import type { AskModelKind } from './entry'
import type { Vocabulary } from './intent'
import type { AskModel } from './model'

const cache = new Map<AskModelKind, Promise<AskModel>>()

/**
 * The model of `kind`, created once per page: it outlives the panel (closing Ask or going back
 * to the landing keeps a downloaded model).
 */
export function getAskModel(
  kind: AskModelKind,
  vocab: Vocabulary,
  /** Checks support again (an unsupported model is dropped and created anew). */
  recheck = false,
): Promise<AskModel> {
  let model = cache.get(kind)
  if (model && recheck) {
    const previous = model
    model = previous.then((m) => {
      if (m.status().state !== 'unsupported') return m
      cache.delete(kind)
      return getAskModel(kind, vocab)
    })
    cache.set(kind, model)
    return model
  }
  if (!model) {
    model =
      kind === 'default'
        ? import('./llm/webllmModel').then(({ createWebLlmModel }) => createWebLlmModel({ vocab }))
        : import('./fakeModel').then(({ createFakeModel }) =>
            createFakeModel({
              vocab,
              unsupported: kind === 'fake-unsupported',
              failLoad: kind === 'fake-error',
            }),
          )
    cache.set(kind, model)
    model.catch(() => cache.delete(kind))
  }
  return model
}
