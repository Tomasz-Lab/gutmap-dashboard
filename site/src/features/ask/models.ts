// Creates the Ask model of a kind (issue #116). Part of the lazy Ask chunk; the fake has its
// own small chunk and the real model (#115) will bring its own worker.
import type { AskModelKind } from './entry'
import type { Vocabulary } from './intent'
import type { AskModel, ModelStatus } from './model'

/** True when the browser exposes WebGPU (the real model needs it; #118 refines the checks). */
export function hasWebGpu(): boolean {
  return typeof navigator !== 'undefined' && (navigator as { gpu?: unknown }).gpu != null
}

/**
 * Stand-in for the real model until #115: reports `unsupported`. #115 replaces this with the
 * worker-backed model, and #118 decides here what to do where WebGPU (or memory) is missing.
 */
function createDefaultModel(): AskModel {
  const status: ModelStatus = hasWebGpu()
    ? {
        state: 'unsupported',
        message: 'The in-browser model is not available in this version yet.',
      }
    : { state: 'unsupported' }
  return {
    status: () => status,
    load: () => Promise.reject(new Error('No model available')),
    generate: () => Promise.reject(new Error('No model available')),
    dispose: () => undefined,
  }
}

const cache = new Map<AskModelKind, Promise<AskModel>>()

/**
 * The model of `kind`, created once per page: it outlives the panel (closing Ask or going back
 * to the landing keeps a downloaded model).
 */
export function getAskModel(kind: AskModelKind, vocab: Vocabulary): Promise<AskModel> {
  let model = cache.get(kind)
  if (!model) {
    model =
      kind === 'default'
        ? Promise.resolve(createDefaultModel())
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
