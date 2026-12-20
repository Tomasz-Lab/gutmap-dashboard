// A deterministic, rule-based stand-in for the Ask model (issue #116), for unit tests, e2e
// (`?askModel=fake`) and demos: no download, no WebGPU. It understands a small subset of
// English (names and aliases from the vocabulary, "older than N", "only", "also", "remove",
// "except", "start over"); it is not meant to be good, only predictable. Its own lazy chunk.
import { UNKNOWN } from '../../engine'
import { AGE_WORDS, resolveValue, type SetField, type SetOpName, type Vocabulary } from './intent'
import { normalizeKey } from './intent/vocabulary'
import { abortError, type AskModel, type AskRequest, type ModelStatus } from './model'

export interface FakeModelOptions {
  vocab: Vocabulary
  /** Pretend the browser cannot run the model. */
  unsupported?: boolean
  /** Make every `load` fail (error state). */
  failLoad?: boolean
  /** Start as if the weights were cached (no consent needed). */
  cached?: boolean
  /** Size shown before the download (default 1.1 GB, like a ~1.5B model in 4-bit). */
  sizeBytes?: number
  /** Duration of the fake download in ms (default 800). */
  loadMs?: number
  /** Time to answer in ms (default 250). */
  answerMs?: number
}

function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(abortError())
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    const onAbort = () => {
      clearTimeout(timer)
      reject(abortError())
    }
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

/** Set fields tried for each phrase, in order (the first that knows the phrase wins). */
const PHRASE_FIELDS: readonly SetField[] = [
  'health',
  'health_group',
  'country',
  'continent',
  'sex',
  'study',
]
/** Words that resolve to something in a table but mean nothing on their own in a question. */
const STOP = new Set(
  'a an the and or of in on at to from for with only also just now same but samples sample people patients cohort cohorts studies study show me all any no yes na none not what do we have who are is'.split(
    ' ',
  ),
)

const ANTIBIOTICS: readonly [RegExp, string][] = [
  [/\b(?:not on|without|no|free of) antibiotics?\b|\bantibiotic[- ]free\b/, 'no'],
  [/\b(?:on|took|taking|with|used) antibiotics?\b|\bantibiotic users?\b/, 'yes'],
]

function setMode(text: string): SetOpName {
  if (/\b(?:except|excluding|exclude|not from|outside)\b/.test(text)) return 'exclude'
  if (/\b(?:remove|drop|without)\b/.test(text)) return 'remove'
  if (/\b(?:also|add|plus)\b/.test(text)) return 'add'
  return 'set'
}

/** The fake's answer to one question, as an intent (not yet validated). */
export function fakeIntent(question: string, vocab: Vocabulary): { ops: unknown[]; reply: string } {
  let text = ` ${normalizeKey(question).replaceAll(/[?!.,;:]/g, ' ')} `
  if (/\b(?:start over|reset|clear (?:all|everything|the filters|filters))\b/.test(text))
    return { ops: [{ op: 'reset' }], reply: 'All filters cleared.' }

  const ops: unknown[] = []
  for (const [pattern, value] of ANTIBIOTICS) {
    if (pattern.test(text)) {
      ops.push({ op: 'set', field: 'antibiotics', values: [value] })
      text = text.replace(pattern, ' ')
      break
    }
  }

  // Numbers: "older than 60", "under 30", "between 20 and 40"; BMI when the question says so.
  const numeric = /\bbmi\b/.test(text) ? 'bmi' : 'age'
  const between = /\b(?:between|from) (\d+(?:\.\d+)?) (?:and|to) (\d+(?:\.\d+)?)\b/.exec(text)
  const over = /\b(?:over|older than|above|at least|more than|aged over) (\d+(?:\.\d+)?)\b/.exec(
    text,
  )
  const under = /\b(?:under|younger than|below|at most|less than) (\d+(?:\.\d+)?)\b/.exec(text)
  if (between) {
    ops.push({ op: 'range', field: numeric, min: Number(between[1]), max: Number(between[2]) })
  } else if (over || under) {
    const op: Record<string, unknown> = { op: 'range', field: numeric }
    if (over) op['min'] = Number(over[1])
    if (under) op['max'] = Number(under[1])
    ops.push(op)
  }
  for (const m of [between, over, under]) if (m) text = text.replace(m[0], ' ')

  // Phrases of up to three words, longest first.
  const words = text.split(/[^\p{L}\p{N}'-]+/u).filter(Boolean)
  const found = new Map<SetField, string[]>()
  for (let i = 0; i < words.length;) {
    let matched = 0
    for (let n = Math.min(3, words.length - i); n >= 1 && matched === 0; n--) {
      const phrase = words.slice(i, i + n).join(' ')
      if (n === 1 && (phrase.length < 2 || STOP.has(phrase) || /^\d/.test(phrase))) continue
      const age = AGE_WORDS.find((w) => w.words.includes(phrase))
      if (age && !ops.some((o) => (o as { field?: string }).field === 'age')) {
        ops.push({ op: 'range', field: 'age', min: age.min, max: age.max })
        matched = n
        break
      }
      for (const field of PHRASE_FIELDS) {
        const values = resolveValue(vocab, field, phrase)
        if (!values || values.every((v) => v === UNKNOWN)) continue
        found.set(field, [...(found.get(field) ?? []), phrase])
        matched = n
        break
      }
    }
    i += Math.max(matched, 1)
  }

  // A capitalised word after "from" / "in" that matched nothing is passed on as a country, so
  // the validator reports it ("Atlantis" is not a country in the data).
  for (const m of question.matchAll(/\b(?:from|in) ([A-Z][\p{L}-]+)/gu)) {
    const word = m[1]!
    if (!PHRASE_FIELDS.some((f) => resolveValue(vocab, f, word)))
      found.set('country', [...(found.get('country') ?? []), word])
  }

  const mode = setMode(text)
  for (const [field, values] of found) {
    // "only men" / "now only Germany" replace; add/remove/exclude apply to the places named.
    const op = field === 'sex' && mode === 'add' ? 'set' : mode
    ops.push({ op, field, values })
  }
  return { ops, reply: ops.length ? 'Done.' : 'I could not find a filter in that question.' }
}

/** A rule-based `AskModel` with a fake download (see the file comment). */
export function createFakeModel(options: FakeModelOptions): AskModel {
  const sizeBytes = options.sizeBytes ?? 1.1e9
  let status: ModelStatus = options.unsupported
    ? { state: 'unsupported' }
    : { state: 'idle', sizeBytes, cached: options.cached ?? false }

  return {
    status: () => status,
    async load(onProgress, signal) {
      if (status.state === 'unsupported') throw new Error('Ask is not supported in this browser.')
      if (status.state === 'ready') return
      const steps = 10
      const before = status
      status = { ...before, state: 'downloading', progress: 0 }
      try {
        for (let i = 1; i <= steps; i++) {
          await wait((options.loadMs ?? 800) / steps, signal)
          if (options.failLoad && i === steps / 2)
            throw new Error('Network error while downloading the model.')
          status = { ...status, progress: i / steps }
          onProgress({ loadedBytes: (sizeBytes * i) / steps, totalBytes: sizeBytes })
        }
      } catch (err) {
        status =
          err instanceof DOMException && err.name === 'AbortError'
            ? before
            : { ...before, state: 'error', message: (err as Error).message }
        throw err
      }
      status = { state: 'ready', sizeBytes, cached: true }
    },
    async generate(request: AskRequest, signal) {
      if (status.state !== 'ready') throw new Error('The model is not loaded.')
      await wait(options.answerMs ?? 250, signal)
      return JSON.stringify(fakeIntent(request.question, options.vocab))
    },
    dispose() {
      status = options.unsupported ? { state: 'unsupported' } : { state: 'idle', sizeBytes }
    },
  }
}
