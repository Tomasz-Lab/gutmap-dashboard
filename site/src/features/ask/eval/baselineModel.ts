// Baseline prompt and an OpenAI-compatible client, to measure real models with the eval
// (issue #113). Not used by the app: the production prompt and runtime belong to the LLM
// worker (#115), which can reuse or replace this. Works with any server that speaks
// `/v1/chat/completions` with JSON-schema output (Ollama, llama.cpp server, vLLM, LM Studio).
import type { FilterState } from '../../../engine'
import {
  buildIntentSchema,
  stateToOps,
  vocabularyHints,
  type SchemaOptions,
  type Vocabulary,
} from '../intent'
import type { AskModel, HistoryEntry } from './runEval'

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

const INSTRUCTIONS = `You turn questions about a gut metagenome dataset into filter operations for a dashboard.
Answer with JSON only: {"ops": [...], "reply": "<one short sentence>"}.
Operations, applied in order to the current filters:
- {"op":"set","field":F,"values":[...]}: select exactly these values (F: sex, country, continent, health, health_group, antibiotics, study)
- {"op":"add"|"remove","field":F,"values":[...]}: add to / remove from the current selection
- {"op":"exclude","field":F,"values":[...]}: everything except these values
- {"op":"range","field":"age"|"bmi"|"depth","min":n,"max":n,"includeUnknown":false}: replace the range; omit an open bound
- {"op":"clear","field":F}: remove one filter; {"op":"reset"}: remove all filters
Use the canonical values below (ISO3 codes, exact health labels, group ids, study accessions).
Only change what the question asks; keep the other current filters. If the question is not about filtering, return no ops and explain in reply.
Examples (not from the data below):
Q: Danish women -> {"ops":[{"op":"set","field":"country","values":["DNK"]},{"op":"set","field":"sex","values":["female"]}],"reply":"Danish women."}
Q: elderly patients with colorectal cancer -> {"ops":[{"op":"range","field":"age","min":65},{"op":"set","field":"health","values":["colorectal cancer"]}],"reply":"Over 65 with CRC."}
Q: (current: country DNK) also Finland, but not on antibiotics -> {"ops":[{"op":"add","field":"country","values":["FIN"]},{"op":"set","field":"antibiotics","values":["no"]}],"reply":"Added Finland."}
Q: everything except Asia -> {"ops":[{"op":"exclude","field":"continent","values":["Asia"]}],"reply":"Outside Asia."}
Q: clear everything -> {"ops":[{"op":"reset"}],"reply":"All filters cleared."}`

/** The current filters as operations (what the model sees as context). */
function currentFilters(state: FilterState): string {
  const ops = stateToOps(state).slice(1)
  return ops.length ? JSON.stringify(ops) : 'none'
}

/** System prompt + earlier turns + the question, for one call. */
export function baselineMessages(
  vocab: Vocabulary,
  question: string,
  state: FilterState,
  history: readonly HistoryEntry[],
): ChatMessage[] {
  const context = [question, ...history.map((h) => h.question)].join(' ')
  const messages: ChatMessage[] = [
    {
      role: 'system',
      content: `${INSTRUCTIONS}\n\n${vocabularyHints(vocab, context)}`,
    },
  ]
  for (const turn of history) {
    messages.push({ role: 'user', content: turn.question })
    messages.push({
      role: 'assistant',
      content: typeof turn.output === 'string' ? turn.output : JSON.stringify(turn.output),
    })
  }
  messages.push({
    role: 'user',
    content: `Current filters: ${currentFilters(state)}\nQuestion: ${question}`,
  })
  return messages
}

export interface OpenAiModelOptions {
  /** Base URL up to `/v1`, e.g. `http://localhost:11434/v1` (Ollama). */
  url: string
  model: string
  /** Schema for constrained output; `none` sends `json_object` mode only. Default `full`. */
  schema?: SchemaOptions['variant'] | 'none'
  apiKey?: string
  fetchFn?: typeof fetch
  /** Per-request timeout in ms (default 120 s); a timed-out call counts as a failed answer. */
  timeoutMs?: number
}

/** An `AskModel` that calls an OpenAI-compatible chat-completions endpoint. */
export function openAiCompatibleModel(vocab: Vocabulary, options: OpenAiModelOptions): AskModel {
  const fetchFn = options.fetchFn ?? fetch
  const variant = options.schema ?? 'full'
  const responseFormat =
    variant === 'none'
      ? { type: 'json_object' }
      : {
          type: 'json_schema',
          json_schema: {
            name: 'filter_intent',
            strict: true,
            schema: buildIntentSchema(vocab, { variant }),
          },
        }
  return async (question, state, history) => {
    const response = await fetchFn(`${options.url.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      signal: AbortSignal.timeout(options.timeoutMs ?? 120_000),
      headers: {
        'content-type': 'application/json',
        ...(options.apiKey ? { authorization: `Bearer ${options.apiKey}` } : {}),
      },
      body: JSON.stringify({
        model: options.model,
        temperature: 0,
        messages: baselineMessages(vocab, question, state, history),
        response_format: responseFormat,
      }),
    })
    if (!response.ok) throw new Error(`HTTP ${response.status}: ${await response.text()}`)
    const body = (await response.json()) as { choices?: { message?: { content?: string } }[] }
    return body.choices?.[0]?.message?.content ?? ''
  }
}
