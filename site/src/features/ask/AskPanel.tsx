import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react'
import { Button } from '../../components/layout'
import type { FieldFilter, FilterState } from '../../engine'
import { useDashboard } from '../../state'
import {
  ASK_EXAMPLES,
  announcement,
  applyFilterState,
  buildRequest,
  conversationReducer,
  initialConversation,
  resolveAnswer,
} from './conversation'
import type { AskModelKind } from './entry'
import { buildIntentSchema, createVocabulary, type Vocabulary } from './intent'
import { isAbortError, type AskModel, type ModelStatus } from './model'
import { getAskModel } from './models'
import styles from './AskPanel.module.css'

const PRIVACY = 'Runs in your browser: your questions never leave this device.'

function formatBytes(bytes: number): string {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`
  return `${Math.max(0, Math.round(bytes / 1e6))} MB`
}

/** Moves focus to the first filter of the sidebar (the classic filters always work). */
function focusFilters() {
  const target = document.querySelector<HTMLElement>(
    '[data-testid^="filter-"] input, [data-testid^="filter-"] button, [data-testid^="filter-"] select',
  )
  target?.scrollIntoView({ block: 'nearest' })
  target?.focus()
}

function message(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

export interface AskPanelBodyProps {
  model: AskModel
  vocab: Vocabulary
  /** The dashboard's current filters. */
  filters: FilterState
  setFieldFilter(field: string, filter: FieldFilter | null): void
  /** False while the panel is collapsed (focus is not moved into a hidden panel). */
  visible?: boolean
  /** Checks again whether Ask can run (unsupported state); omitted: no button. */
  onRecheck?: () => void
}

/**
 * The Ask panel (spec "Ask mode"): consent and download, the question box, example chips and
 * the conversation with Undo and Start over. Filters are changed only through
 * `setFieldFilter`, like the sidebar does.
 */
export function AskPanelBody({
  model,
  vocab,
  filters,
  setFieldFilter,
  visible = true,
  onRecheck,
}: AskPanelBodyProps) {
  const [status, setStatus] = useState<ModelStatus>(() => model.status())
  const [conversation, dispatch] = useReducer(conversationReducer, initialConversation)
  const [question, setQuestion] = useState('')
  const [live, setLive] = useState('')
  const schema = useMemo(() => buildIntentSchema(vocab), [vocab])
  const inputRef = useRef<HTMLInputElement>(null)
  const loadAbort = useRef<AbortController | null>(null)
  const askAbort = useRef<AbortController | null>(null)
  // Answers arrive asynchronously: read the filters (and turns) as they are then, not as they
  // were when the question was sent, so changes made meanwhile in the sidebar are kept.
  const filtersRef = useRef(filters)
  const turnsRef = useRef(conversation.turns)
  useLayoutEffect(() => {
    filtersRef.current = filters
    turnsRef.current = conversation.turns
  }, [filters, conversation.turns])

  const focusInput = () => requestAnimationFrame(() => inputRef.current?.focus())
  const applyState = useCallback(
    (target: FilterState) => {
      applyFilterState(filtersRef.current, target, setFieldFilter)
      filtersRef.current = target
    },
    [setFieldFilter],
  )

  const load = useCallback(() => {
    loadAbort.current?.abort()
    const controller = new AbortController()
    loadAbort.current = controller
    setStatus({ ...model.status(), state: 'downloading', progress: 0 })
    model
      .load(
        (p) =>
          setStatus((s) => ({
            ...s,
            progress: p.totalBytes > 0 ? p.loadedBytes / p.totalBytes : undefined,
          })),
        controller.signal,
      )
      .then(() => {
        if (controller.signal.aborted) return
        setStatus(model.status())
        setLive('Model ready. Ask a question.')
      })
      .catch((err: unknown) => {
        if (isAbortError(err) || controller.signal.aborted) setStatus(model.status())
        else setStatus({ ...model.status(), state: 'error', message: message(err) })
      })
  }, [model])

  // A cached model loads without asking again (no download, no network).
  useEffect(() => {
    const initial = model.status()
    if (initial.state !== 'idle' || !initial.cached) return
    const timer = setTimeout(load, 0)
    return () => clearTimeout(timer)
  }, [model, load])

  useEffect(
    () => () => {
      loadAbort.current?.abort()
      askAbort.current?.abort()
    },
    [],
  )

  const ready = status.state === 'ready'
  useEffect(() => {
    if (ready && visible) focusInput()
  }, [ready, visible])

  const ask = (text: string) => {
    const q = text.trim()
    if (!q || !ready || conversation.pending) return
    const id = conversation.nextId
    dispatch({ type: 'asked', question: q })
    setQuestion('')
    setLive('')
    const controller = new AbortController()
    askAbort.current = controller
    const request = buildRequest(q, turnsRef.current, filtersRef.current, vocab, schema)
    model
      .generate(request, controller.signal)
      .then((output) => {
        if (controller.signal.aborted) return
        const turn = resolveAnswer(output, filtersRef.current, vocab)
        applyState(turn.stateAfter)
        dispatch({ type: 'answered', id, turn })
        setLive(announcement(turn))
      })
      .catch((err: unknown) => {
        if (isAbortError(err) || controller.signal.aborted) {
          dispatch({ type: 'cancelled', id })
          return
        }
        dispatch({ type: 'failed', id, message: message(err) })
        setLive(`The model could not answer: ${message(err)}`)
      })
  }

  const [removing, setRemoving] = useState(false)
  const removeModel = () => {
    if (!model.remove || removing) return
    askAbort.current?.abort()
    setRemoving(true)
    model
      .remove()
      .then(() => {
        dispatch({ type: 'startOver' })
        setStatus(model.status())
        setLive('Downloaded model removed.')
      })
      .catch((err: unknown) => setLive(`The model could not be removed: ${message(err)}`))
      .finally(() => setRemoving(false))
  }

  const useFilters = (
    <Button size="sm" variant="ghost" onClick={focusFilters} data-testid="ask-use-filters">
      Use the filters instead
    </Button>
  )

  const stop = () => {
    askAbort.current?.abort()
    if (conversation.pending) dispatch({ type: 'cancelled', id: conversation.pending.id })
    setLive('Question cancelled.')
  }

  const undo = (id: number) => {
    const turn = conversation.turns.find((t) => t.id === id)
    if (!turn) return
    applyState(turn.stateBefore)
    dispatch({ type: 'undo', id })
    setLive(`Undone: ${turn.question}. Filters restored.`)
    focusInput()
  }

  const startOver = () => {
    askAbort.current?.abort()
    applyState({})
    dispatch({ type: 'startOver' })
    setQuestion('')
    setLive('Started over: all filters cleared.')
    focusInput()
  }

  const { turns, pending, failure } = conversation
  const hasConversation = turns.length > 0 || pending !== null || failure !== null

  return (
    <div className={styles.panel} data-testid="ask-panel" data-state={status.state}>
      <div className="visually-hidden" role="status" aria-live="polite" aria-atomic="true">
        {live}
      </div>

      {status.state === 'unsupported' && (
        <div className={styles.notice} data-testid="ask-unsupported">
          <p className={styles.title}>Ask is not available in this browser</p>
          <p>
            {status.message ??
              'Ask runs a language model on your device and needs WebGPU. It works in recent desktop Chrome or Edge, Safari 26 or later, and Firefox 141 or later on Windows.'}
          </p>
          <p className={styles.muted}>The filters below work as usual.</p>
          <div className={styles.actions}>
            {onRecheck && (
              <Button size="sm" onClick={onRecheck} data-testid="ask-recheck">
                Check again
              </Button>
            )}
            {useFilters}
          </div>
        </div>
      )}

      {status.state === 'idle' && (
        <div className={styles.notice} data-testid="ask-consent">
          <p className={styles.title}>Ask the dashboard in plain English</p>
          <p>
            Ask sets the filters for you from a question such as “women from Germany over 60”. It
            uses a language model that runs entirely in your browser, so it has to be downloaded
            first.
          </p>
          <ul className={styles.facts}>
            <li>
              <strong>
                Large one-time download
                {status.sizeBytes ? ` of about ${formatBytes(status.sizeBytes)}` : ''}
              </strong>{' '}
              (several minutes on a typical connection). It is stored on this device by your
              browser, so later visits start in seconds; you can remove it at any time.
            </li>
            <li>Needs a computer with a recent graphics chip (about 4 GB of graphics memory).</li>
            <li>{PRIVACY}</li>
            <li>No need to download anything to use the filters: they always work without Ask.</li>
          </ul>
          <Button variant="primary" onClick={load} data-testid="ask-download">
            Download model
          </Button>
        </div>
      )}

      {status.state === 'downloading' && (
        <div className={styles.notice} data-testid="ask-downloading">
          <p className={styles.title} id="ask-progress-label">
            {status.cached ? 'Loading the model…' : 'Downloading the model…'}
          </p>
          <div
            className={styles.progress}
            role="progressbar"
            aria-labelledby="ask-progress-label"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round((status.progress ?? 0) * 100)}
          >
            <div
              className={styles.progressFill}
              style={{ width: `${Math.round((status.progress ?? 0) * 100)}%` }}
            />
          </div>
          <p className={styles.muted} data-testid="ask-progress-text">
            {status.sizeBytes
              ? `${formatBytes((status.progress ?? 0) * status.sizeBytes)} of ${formatBytes(status.sizeBytes)} (${Math.round((status.progress ?? 0) * 100)}%)`
              : `${Math.round((status.progress ?? 0) * 100)}%`}
          </p>
          <Button size="sm" onClick={() => loadAbort.current?.abort()}>
            Cancel
          </Button>
        </div>
      )}

      {status.state === 'error' && (
        <div className={`${styles.notice} ${styles.error}`} data-testid="ask-error" role="alert">
          <p className={styles.title}>The model could not be loaded</p>
          {status.message && <p>{status.message}</p>}
          <p className={styles.muted}>The filters below work as usual.</p>
          <div className={styles.actions}>
            <Button size="sm" onClick={load} data-testid="ask-retry">
              Try again
            </Button>
            {useFilters}
          </div>
        </div>
      )}

      {ready && (
        <>
          <form
            className={styles.form}
            onSubmit={(event) => {
              event.preventDefault()
              ask(question)
            }}
          >
            <label className="visually-hidden" htmlFor="ask-question">
              Ask a question about the samples
            </label>
            <input
              ref={inputRef}
              id="ask-question"
              className={styles.input}
              type="text"
              placeholder="Ask about samples…"
              autoComplete="off"
              maxLength={300}
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              data-testid="ask-input"
            />
            {pending ? (
              <Button onClick={stop} data-testid="ask-stop">
                Stop
              </Button>
            ) : (
              <Button type="submit" variant="primary" disabled={!question.trim()}>
                Ask
              </Button>
            )}
          </form>
          <p className={styles.muted}>{PRIVACY}</p>

          {!hasConversation && (
            <div className={styles.examples} role="group" aria-label="Example questions">
              {ASK_EXAMPLES.map((example) => (
                <button
                  key={example}
                  type="button"
                  className={styles.chip}
                  onClick={() => ask(example)}
                >
                  {example}
                </button>
              ))}
            </div>
          )}

          {hasConversation && (
            <>
              <ol className={styles.turns} aria-label="Conversation" data-testid="ask-turns">
                {turns.map((turn) => (
                  <li key={turn.id} className={styles.turn} data-testid="ask-turn">
                    <p className={styles.question}>{turn.question}</p>
                    <p className={styles.confirmation}>{turn.confirmation}</p>
                    {turn.notUnderstood.length > 0 && (
                      <p className={styles.muted}>Not understood: {turn.notUnderstood.join(' ')}</p>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      className={styles.undo}
                      onClick={() => undo(turn.id)}
                      disabled={pending !== null}
                      aria-label={`Undo: ${turn.question}`}
                    >
                      Undo
                    </Button>
                  </li>
                ))}
                {pending && (
                  <li className={styles.turn} aria-busy="true" data-testid="ask-pending">
                    <p className={styles.question}>{pending.question}</p>
                    <p className={styles.muted}>Thinking…</p>
                  </li>
                )}
              </ol>
              {failure && (
                <div className={`${styles.notice} ${styles.error}`} data-testid="ask-failure">
                  <p>The model could not answer: {failure.message}</p>
                  <Button size="sm" onClick={() => ask(failure.question)}>
                    Try again
                  </Button>
                </div>
              )}
              <Button
                variant="ghost"
                size="sm"
                className={styles.startOver}
                onClick={startOver}
                data-testid="ask-start-over"
              >
                Start over
              </Button>
            </>
          )}
          {model.remove && (
            <Button
              variant="ghost"
              size="sm"
              className={styles.remove}
              onClick={removeModel}
              disabled={removing}
              data-testid="ask-remove-model"
            >
              {removing
                ? 'Removing…'
                : `Remove downloaded model${status.sizeBytes ? ` (${formatBytes(status.sizeBytes)})` : ''}`}
            </Button>
          )}
        </>
      )}
    </div>
  )
}

export interface AskPanelProps {
  kind: AskModelKind
  visible?: boolean
}

/** The Ask panel wired to the dashboard (the lazy chunk's default export). */
export default function AskPanel({ kind, visible = true }: AskPanelProps) {
  const { datasetInfo, filters, setFieldFilter } = useDashboard()
  const vocab = useMemo(
    () =>
      datasetInfo
        ? createVocabulary(
            datasetInfo.columns,
            { countries: datasetInfo.countries, health: datasetInfo.health },
            datasetInfo.studies,
          )
        : null,
    [datasetInfo],
  )
  const [model, setModel] = useState<AskModel | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!vocab) return
    let cancelled = false
    getAskModel(kind, vocab, attempt > 0).then(
      (m) => !cancelled && setModel(m),
      (err: unknown) => !cancelled && setError(message(err)),
    )
    return () => {
      cancelled = true
    }
  }, [kind, vocab, attempt])

  if (error) return <p role="alert">Ask could not start: {error}</p>
  if (!vocab || !model) return <p className={styles.muted}>Waiting for the data…</p>
  return (
    <AskPanelBody
      model={model}
      vocab={vocab}
      filters={filters}
      setFieldFilter={setFieldFilter}
      visible={visible}
      onRecheck={() => {
        setModel(null)
        setAttempt((n) => n + 1)
      }}
    />
  )
}
