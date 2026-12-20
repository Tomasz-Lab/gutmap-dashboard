// Which Ask model the dashboard offers (issue #116). Tiny and dependency-free: it is part of
// the dashboard chunk, everything else of Ask is a lazy chunk.

/**
 * The real in-browser model (#115) is offered by default. `?askModel=…` picks a fake instead
 * (tests, demos; it works in every build).
 */
export const ASK_DEFAULT_MODEL_AVAILABLE = true

/** `default`: the real model (#115/#118); the `fake*` kinds: `fakeModel.ts`, for tests and demos. */
export type AskModelKind = 'default' | 'fake' | 'fake-unsupported' | 'fake-error'

const KINDS: readonly AskModelKind[] = ['default', 'fake', 'fake-unsupported', 'fake-error']

/**
 * The model to use for this page (`?askModel=fake` etc. works in every build: e2e runs against
 * the production build), or `null` when Ask is not offered.
 */
export function askModelKind(search: string): AskModelKind | null {
  const param = new URLSearchParams(search).get('askModel')
  if (param && (KINDS as readonly string[]).includes(param)) return param as AskModelKind
  return ASK_DEFAULT_MODEL_AVAILABLE ? 'default' : null
}
