// The LLM worker's logic (issue #115), apart from `@mlc-ai/web-llm` so it is unit-tested with a
// mocked engine. One request at a time (the engine is single-stream): answers queue, and a
// cancel interrupts the running one. See docs/architecture.md ("Ask: LLM worker").
import { ASK_MAX_TOKENS } from './config'
import type { CompletionInput, FromWorker, ToWorker } from './protocol'

/** The part of WebLLM's `MLCEngine` the worker uses. */
export interface ChatEngine {
  chat: {
    completions: {
      create(request: {
        messages: CompletionInput['messages']
        temperature: number
        max_tokens: number
        response_format: { type: 'json_object'; schema: string }
        extra_body: { enable_thinking: boolean }
        stream?: false
      }): Promise<{
        choices: { finish_reason: string | null; message: { content: string | null } }[]
      }>
    }
  }
  interruptGenerate(): void | Promise<void>
}

export interface HostDeps {
  createEngine(
    modelId: string,
    onProgress: (report: { progress: number; text: string }) => void,
  ): Promise<ChatEngine>
  deleteCache(modelId: string): Promise<void>
  post(message: FromWorker): void
}

/** Qwen3 writes an empty `<think></think>` block before the JSON even with thinking off. */
export function stripThink(text: string): string {
  return text.replaceAll(/<think>[\s\S]*?<\/think>/g, '').trim()
}

export class AbortedError extends Error {
  override name = 'AbortError'
  constructor() {
    super('The operation was aborted.')
  }
}

/** The answer text of a completion, or an error for a cut-off or interrupted answer. */
export function completionText(choice: {
  finish_reason: string | null
  message: { content: string | null }
}): string {
  if (choice.finish_reason === 'abort') throw new AbortedError()
  if (choice.finish_reason === 'length')
    throw new Error('The model’s answer was cut off. Try a shorter question.')
  return stripThink(choice.message.content ?? '')
}

export function createHost(deps: HostDeps) {
  let engine: Promise<ChatEngine> | null = null
  let queue: Promise<unknown> = Promise.resolve()
  let running: number | null = null
  const cancelled = new Set<number>()

  async function complete(input: CompletionInput): Promise<string> {
    const e = await engine!
    const response = await e.chat.completions.create({
      messages: input.messages,
      temperature: 0,
      max_tokens: ASK_MAX_TOKENS,
      response_format: { type: 'json_object', schema: input.schema },
      extra_body: { enable_thinking: false },
      stream: false,
    })
    const choice = response.choices[0]
    if (!choice) throw new Error('The model returned no answer.')
    return completionText(choice)
  }

  function fail(id: number, err: unknown) {
    const error = err instanceof Error ? err : new Error(String(err))
    deps.post({ type: 'error', id, message: error.message, name: error.name })
  }

  /** Runs `task` after the previous one (one engine call at a time). */
  function enqueue(task: () => Promise<void>) {
    queue = queue.then(task, task)
  }

  function handle(message: ToWorker): void {
    switch (message.type) {
      case 'load': {
        const { id, modelId, warmup } = message
        engine ??= deps.createEngine(modelId, ({ progress, text }) =>
          deps.post({ type: 'progress', id, progress, text }),
        )
        const loading = engine
        enqueue(async () => {
          try {
            await loading
            // The first call compiles shaders and the grammar (seconds): do it now, hidden.
            if (warmup) await complete(warmup).catch(() => undefined)
            deps.post({ type: 'loaded', id })
          } catch (err) {
            if (engine === loading) engine = null
            fail(id, err)
          }
        })
        return
      }
      case 'ask': {
        const { id, messages, schema } = message
        enqueue(async () => {
          if (cancelled.delete(id)) return fail(id, new AbortedError())
          if (!engine) return fail(id, new Error('The model is not loaded.'))
          running = id
          try {
            const text = await complete({ messages, schema })
            if (cancelled.delete(id)) throw new AbortedError()
            deps.post({ type: 'answer', id, text })
          } catch (err) {
            cancelled.delete(id)
            fail(id, err)
          } finally {
            running = null
          }
        })
        return
      }
      case 'cancel': {
        cancelled.add(message.id)
        if (running === message.id && engine)
          void engine.then((e) => e.interruptGenerate()).catch(() => undefined)
        return
      }
      case 'delete': {
        const { id, modelId } = message
        enqueue(async () => {
          try {
            await deps.deleteCache(modelId)
            deps.post({ type: 'deleted', id })
          } catch (err) {
            fail(id, err)
          }
        })
        return
      }
    }
  }

  return { handle }
}
