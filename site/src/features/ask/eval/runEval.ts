// Eval harness for Ask (issue #113): runs a model over the question set, validates and applies
// its output exactly like the app will, and scores the resulting filter state. Pure: the
// model is a function, so the same harness runs fakes in Vitest and real models from a test
// opted into with an env var (see live.test.ts) or from Playwright in a browser.
import type { FieldFilter, FilterState } from '../../../engine'
import { applyOps, validateIntent, type Vocabulary } from '../intent'

export interface EvalTurn {
  q: string
  expected: FilterState
}

export interface SingleCase extends EvalTurn {
  id: string
  tags: string[]
  /** Filters before the question (default: none). */
  start?: FilterState
}

export interface MultiCase {
  id: string
  tags: string[]
  /** Turns of one conversation, starting from no filters. */
  turns: EvalTurn[]
}

export interface EvalSet {
  version: number
  dataset: string
  single: SingleCase[]
  multi: MultiCase[]
}

/** An earlier turn of the conversation, as the app will keep it. */
export interface HistoryEntry {
  question: string
  /** What the model returned. */
  output: unknown
  /** Filters after the turn. */
  state: FilterState
}

/** A model under test: question + current filters + earlier turns -> raw output. */
export type AskModel = (
  question: string,
  state: FilterState,
  history: readonly HistoryEntry[],
) => Promise<unknown>

export interface CaseResult {
  /** `s012`, or `m03#2` for turn 2 (0-based) of conversation m03. */
  id: string
  q: string
  expected: FilterState
  actual: FilterState
  exact: boolean
  /** The output failed validation (bad JSON, unknown field/value, …) or the model threw. */
  invalid: boolean
  errors: string[]
  output: unknown
  /** Fields set in the expected or the actual state, and how many of them match. */
  fields: { field: string; correct: boolean }[]
}

export interface Score {
  total: number
  exact: number
  invalid: number
  exactRate: number
  invalidRate: number
}

export interface EvalReport {
  single: Score
  /** Every turn of every conversation, each scored from the model's own previous state. */
  multiTurns: Score
  /** Conversations whose every turn matched. */
  multiConversations: { total: number; exact: number; exactRate: number }
  /** Per filter field, over single-turn questions and turns where the field is set in either state. */
  perField: Record<string, { total: number; correct: number; accuracy: number }>
  cases: CaseResult[]
}

export interface RunEvalOptions {
  /** Called after every scored question or turn (progress). */
  onCase?: (result: CaseResult) => void
  /** Only cases whose id passes (e.g. a quick subset). */
  include?: (id: string) => boolean
}

/** True when the filter narrows the selection (same rule as the engine). */
function isActive(filter: FieldFilter): boolean {
  if (filter.kind === 'set') return filter.values.length > 0
  return filter.min !== undefined || filter.max !== undefined || !filter.includeUnknown
}

/** A state in a comparable form: inactive filters dropped, set values sorted, keys sorted. */
export function canonicalState(state: FilterState): FilterState {
  const out: FilterState = {}
  for (const field of Object.keys(state).sort()) {
    const filter = state[field]!
    if (!isActive(filter)) continue
    if (filter.kind === 'set') {
      out[field] = { kind: 'set', values: [...new Set(filter.values)].sort() }
    } else {
      const range: FieldFilter = { kind: 'range', includeUnknown: filter.includeUnknown }
      if (filter.min !== undefined) range.min = filter.min
      if (filter.max !== undefined) range.max = filter.max
      out[field] = range
    }
  }
  return out
}

const same = (a: FieldFilter | undefined, b: FieldFilter | undefined) =>
  JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

async function scoreTurn(
  model: AskModel,
  vocab: Vocabulary,
  id: string,
  q: string,
  start: FilterState,
  expectedRaw: FilterState,
  history: readonly HistoryEntry[],
): Promise<CaseResult> {
  let output: unknown
  let errors: string[]
  let actualRaw: FilterState
  try {
    output = await model(q, start, history)
    const result = validateIntent(output, vocab)
    errors = result.errors
    // The app applies the valid operations even when others were rejected.
    actualRaw = applyOps(start, result.ops, vocab)
  } catch (error) {
    output = undefined
    errors = [`model failed: ${error instanceof Error ? error.message : String(error)}`]
    actualRaw = start
  }
  const expected = canonicalState(expectedRaw)
  const actual = canonicalState(actualRaw)
  const fields = [...new Set([...Object.keys(expected), ...Object.keys(actual)])]
    .sort()
    .map((field) => ({ field, correct: same(expected[field], actual[field]) }))
  return {
    id,
    q,
    expected,
    actual,
    exact: fields.every((f) => f.correct),
    invalid: errors.length > 0,
    errors,
    output,
    fields,
  }
}

function score(results: CaseResult[]): Score {
  const total = results.length
  const exact = results.filter((r) => r.exact).length
  const invalid = results.filter((r) => r.invalid).length
  return {
    total,
    exact,
    invalid,
    exactRate: total ? exact / total : 0,
    invalidRate: total ? invalid / total : 0,
  }
}

/**
 * Runs `model` over the eval set, one question at a time. Single-turn questions start from
 * their `start` state; conversations are cascaded (each turn starts from the state the model's
 * previous answer produced, with that history), which is what a user sees.
 */
export async function runEval(
  model: AskModel,
  set: EvalSet,
  vocab: Vocabulary,
  options: RunEvalOptions = {},
): Promise<EvalReport> {
  const include = options.include ?? (() => true)
  const single: CaseResult[] = []
  for (const c of set.single) {
    if (!include(c.id)) continue
    const result = await scoreTurn(model, vocab, c.id, c.q, c.start ?? {}, c.expected, [])
    single.push(result)
    options.onCase?.(result)
  }

  const turns: CaseResult[] = []
  let conversations = 0
  let conversationsExact = 0
  for (const c of set.multi) {
    if (!include(c.id)) continue
    conversations++
    const history: HistoryEntry[] = []
    let state: FilterState = {}
    let allExact = true
    for (const [i, turn] of c.turns.entries()) {
      const result = await scoreTurn(model, vocab, `${c.id}#${i}`, turn.q, state, turn.expected, [
        ...history,
      ])
      turns.push(result)
      options.onCase?.(result)
      allExact &&= result.exact
      history.push({ question: turn.q, output: result.output, state: result.actual })
      state = result.actual
    }
    if (allExact) conversationsExact++
  }

  const perField: EvalReport['perField'] = {}
  for (const r of [...single, ...turns]) {
    for (const { field, correct } of r.fields) {
      const entry = (perField[field] ??= { total: 0, correct: 0, accuracy: 0 })
      entry.total++
      if (correct) entry.correct++
    }
  }
  for (const entry of Object.values(perField)) entry.accuracy = entry.correct / entry.total

  return {
    single: score(single),
    multiTurns: score(turns),
    multiConversations: {
      total: conversations,
      exact: conversationsExact,
      exactRate: conversations ? conversationsExact / conversations : 0,
    },
    perField,
    cases: [...single, ...turns],
  }
}

const pct = (x: number) => `${(100 * x).toFixed(1)}%`

/** Plain-text summary of a report, with the failed cases (for logs and PR comments). */
export function formatReport(report: EvalReport, maxFailures = 30): string {
  const lines = [
    `single-turn exact: ${report.single.exact}/${report.single.total} (${pct(report.single.exactRate)}), invalid output: ${pct(report.single.invalidRate)}`,
    `multi-turn turns exact: ${report.multiTurns.exact}/${report.multiTurns.total} (${pct(report.multiTurns.exactRate)}), invalid output: ${pct(report.multiTurns.invalidRate)}`,
    `multi-turn conversations exact: ${report.multiConversations.exact}/${report.multiConversations.total} (${pct(report.multiConversations.exactRate)})`,
    'per field:',
    ...Object.entries(report.perField)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([f, s]) => `  ${f}: ${s.correct}/${s.total} (${pct(s.accuracy)})`),
  ]
  const failures = report.cases.filter((c) => !c.exact)
  if (failures.length) lines.push(`failures (${failures.length}):`)
  for (const c of failures.slice(0, maxFailures)) {
    lines.push(`  ${c.id} "${c.q}"`)
    lines.push(`    expected ${JSON.stringify(c.expected)}`)
    lines.push(`    actual   ${JSON.stringify(c.actual)}`)
    if (c.errors.length) lines.push(`    errors   ${c.errors.join('; ')}`)
  }
  return lines.join('\n')
}
