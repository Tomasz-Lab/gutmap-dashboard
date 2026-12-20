import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import type { FieldFilter, FilterState } from '../../engine'
import { AskPanelBody } from './AskPanel'
import { askModelKind } from './entry'
import { createFakeModel, type FakeModelOptions } from './fakeModel'
import { syntheticVocabulary } from './intent/__fixtures__/synthetic'
import { abortError, type AskModel, type ModelStatus } from './model'

const vocab = syntheticVocabulary()

afterEach(cleanup)

/** The panel with filters held in React state, like the dashboard. */
function Harness({ model, initial = {} }: { model: AskModel; initial?: FilterState }) {
  const [filters, setFilters] = useState<FilterState>(initial)
  const setFieldFilter = (field: string, filter: FieldFilter | null) =>
    setFilters((current) => {
      const { [field]: _old, ...rest } = current
      return filter ? { ...rest, [field]: filter } : rest
    })
  return (
    <>
      <pre data-testid="filters">{JSON.stringify(filters)}</pre>
      <button
        type="button"
        onClick={() => setFieldFilter('sex', { kind: 'set', values: ['male'] })}
      >
        Tick male
      </button>
      <AskPanelBody model={model} vocab={vocab} filters={filters} setFieldFilter={setFieldFilter} />
    </>
  )
}

const fake = (options: Partial<FakeModelOptions> = {}) =>
  createFakeModel({ vocab, loadMs: 20, answerMs: 20, sizeBytes: 1.1e9, ...options })

const filters = () => JSON.parse(screen.getByTestId('filters').textContent!) as FilterState
const live = () => screen.getByRole('status')

async function ready(model: AskModel) {
  await model.load(() => undefined)
  render(<Harness model={model} />)
  return screen.getByRole('textbox', { name: 'Ask a question about the samples' })
}

function ask(input: HTMLElement, question: string) {
  fireEvent.change(input, { target: { value: question } })
  fireEvent.click(screen.getByRole('button', { name: 'Ask' }))
}

describe('AskPanelBody', () => {
  it('removes the downloaded model and returns to the consent screen', async () => {
    const base = fake()
    let removed = false
    const model: AskModel = {
      ...base,
      status: () =>
        removed
          ? { state: 'idle', sizeBytes: 2.3e9, cached: false }
          : { ...base.status(), sizeBytes: 2.3e9 },
      remove: async () => {
        removed = true
      },
    }
    await ready(model)
    fireEvent.click(screen.getByRole('button', { name: 'Remove downloaded model (2.3 GB)' }))
    await waitFor(() => expect(screen.getByTestId('ask-consent')).toBeInTheDocument())
    expect(live()).toHaveTextContent('Downloaded model removed.')
  })

  it('offers Try again and the filters when loading fails', async () => {
    render(<Harness model={fake({ failLoad: true })} />)
    fireEvent.click(screen.getByRole('button', { name: 'Download model' }))
    const error = await screen.findByTestId('ask-error')
    expect(within(error).getByRole('button', { name: 'Try again' })).toBeInTheDocument()
    expect(
      within(error).getByRole('button', { name: 'Use the filters instead' }),
    ).toBeInTheDocument()
  })

  it('shows download progress in bytes', async () => {
    render(<Harness model={fake({ loadMs: 2000 })} />)
    fireEvent.click(screen.getByRole('button', { name: 'Download model' }))
    await waitFor(() =>
      expect(screen.getByTestId('ask-progress-text')).toHaveTextContent(
        /\d+ MB of 1\.1 GB \(\d+%\)/,
      ),
    )
  })

  it('explains an unsupported browser and names browsers that work', () => {
    render(<Harness model={fake({ unsupported: true })} />)
    const notice = screen.getByTestId('ask-unsupported')
    expect(notice).toHaveTextContent('needs WebGPU')
    expect(notice).toHaveTextContent('Chrome or Edge')
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('asks for consent with the size and privacy note before any download', async () => {
    const model = fake()
    render(<Harness model={model} />)
    const consent = screen.getByTestId('ask-consent')
    expect(consent).toHaveTextContent('about 1.1 GB')
    expect(consent).toHaveTextContent('your questions never leave this device')
    expect(model.status().state).toBe('idle')

    fireEvent.click(screen.getByRole('button', { name: 'Download model' }))
    expect(await screen.findByRole('progressbar')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('textbox')).toBeInTheDocument())
    await waitFor(() => expect(live()).toHaveTextContent('Model ready'))
  })

  it('cancels a download and returns to the consent screen', async () => {
    render(<Harness model={fake({ loadMs: 5000 })} />)
    fireEvent.click(screen.getByRole('button', { name: 'Download model' }))
    await screen.findByRole('progressbar')
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(await screen.findByTestId('ask-consent')).toBeInTheDocument()
  })

  it('shows a failed download with Try again', async () => {
    render(<Harness model={fake({ failLoad: true })} />)
    fireEvent.click(screen.getByRole('button', { name: 'Download model' }))
    const error = await screen.findByTestId('ask-error')
    expect(error).toHaveTextContent('Network error')
    expect(within(error).getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })

  it('loads a cached model without asking again', async () => {
    render(<Harness model={fake({ cached: true })} />)
    expect(await screen.findByRole('textbox')).toBeInTheDocument()
    expect(screen.queryByTestId('ask-consent')).toBeNull()
  })

  it('applies an answer, confirms it, and refines it with a follow-up', async () => {
    const input = await ready(fake())
    // Examples are offered before the first question.
    expect(screen.getByRole('group', { name: 'Example questions' })).toBeInTheDocument()

    ask(input, 'Women from Germany')
    // Thinking: the question shows with a Stop button.
    expect(screen.getByTestId('ask-pending')).toHaveTextContent('Women from Germany')
    expect(screen.getByRole('button', { name: 'Stop' })).toBeInTheDocument()
    await waitFor(() => expect(screen.getAllByTestId('ask-turn')).toHaveLength(1))
    expect(filters()).toEqual({
      sex: { kind: 'set', values: ['female'] },
      country_iso3: { kind: 'set', values: ['DEU'] },
    })
    expect(screen.getByTestId('ask-turn')).toHaveTextContent(
      'Set Sex to Female and set Country to Germany.',
    )
    expect(live()).toHaveTextContent('Set Sex to Female and set Country to Germany.')

    ask(input, 'same but older than 60')
    await waitFor(() => expect(screen.getAllByTestId('ask-turn')).toHaveLength(2))
    expect(filters()['age_years']).toEqual({ kind: 'range', min: 60, includeUnknown: false })
    expect(live()).toHaveTextContent('Set Age to ≥ 60 (unknown excluded).')
  })

  it('says what was not understood and applies the rest', async () => {
    const input = await ready(fake())
    ask(input, 'Women from Atlantis')
    await waitFor(() => expect(screen.getAllByTestId('ask-turn')).toHaveLength(1))
    expect(filters()).toEqual({ sex: { kind: 'set', values: ['female'] } })
    expect(screen.getByTestId('ask-turn')).toHaveTextContent(
      'Not understood: “Atlantis” is not a country in the data.',
    )
  })

  it('changes nothing for a question that is not about filters, and says what works', async () => {
    const input = await ready(fake())
    ask(input, 'how many samples are there?')
    await waitFor(() => expect(screen.getAllByTestId('ask-turn')).toHaveLength(1))
    expect(filters()).toEqual({})
    expect(screen.getByTestId('ask-turn')).toHaveTextContent('No filter changes. Try naming')
  })

  it('keeps manual changes made between turns, and Undo restores the state before a turn', async () => {
    const input = await ready(fake())
    ask(input, 'from Germany')
    await waitFor(() => expect(screen.getAllByTestId('ask-turn')).toHaveLength(1))
    fireEvent.click(screen.getByRole('button', { name: 'Tick male' }))
    ask(input, 'older than 60')
    await waitFor(() => expect(screen.getAllByTestId('ask-turn')).toHaveLength(2))
    expect(Object.keys(filters()).sort()).toEqual(['age_years', 'country_iso3', 'sex'])

    fireEvent.click(screen.getByRole('button', { name: 'Undo: older than 60' }))
    expect(filters()).toEqual({
      country_iso3: { kind: 'set', values: ['DEU'] },
      sex: { kind: 'set', values: ['male'] },
    })
    expect(screen.getAllByTestId('ask-turn')).toHaveLength(1)
    expect(live()).toHaveTextContent('Undone: older than 60')

    fireEvent.click(screen.getByRole('button', { name: 'Undo: from Germany' }))
    expect(filters()).toEqual({})
    expect(screen.queryByTestId('ask-turn')).toBeNull()
  })

  it('Start over clears the filters and the conversation', async () => {
    const input = await ready(fake())
    ask(input, 'women')
    await waitFor(() => expect(screen.getAllByTestId('ask-turn')).toHaveLength(1))
    fireEvent.click(screen.getByRole('button', { name: 'Start over' }))
    expect(filters()).toEqual({})
    expect(screen.queryByTestId('ask-turns')).toBeNull()
    expect(live()).toHaveTextContent('Started over')
  })

  it('Stop cancels a pending question without touching the filters', async () => {
    const input = await ready(fake({ answerMs: 5000 }))
    ask(input, 'women')
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
    expect(screen.queryByTestId('ask-pending')).toBeNull()
    expect(filters()).toEqual({})
  })

  it('shows a model error with Try again and leaves the filters alone', async () => {
    let fail = true
    const status: ModelStatus = { state: 'ready' }
    const model: AskModel = {
      status: () => status,
      load: () => Promise.resolve(),
      generate: (_req, signal) =>
        signal?.aborted
          ? Promise.reject(abortError())
          : fail
            ? Promise.reject(new Error('out of memory'))
            : Promise.resolve('{"ops":[{"op":"set","field":"sex","values":["male"]}]}'),
      dispose: () => undefined,
    }
    const input = await ready(model)
    ask(input, 'men')
    const failure = await screen.findByTestId('ask-failure')
    expect(failure).toHaveTextContent('out of memory')
    expect(filters()).toEqual({})
    fail = false
    await act(async () => {
      fireEvent.click(within(failure).getByRole('button', { name: 'Try again' }))
    })
    await waitFor(() => expect(filters()).toEqual({ sex: { kind: 'set', values: ['male'] } }))
  })
})

describe('askModelKind', () => {
  it('offers the real model by default and fakes on request', () => {
    expect(askModelKind('')).toBe('default')
    expect(askModelKind('?view=explore&askModel=fake')).toBe('fake')
    expect(askModelKind('?askModel=fake-unsupported')).toBe('fake-unsupported')
    expect(askModelKind('?askModel=nonsense')).toBe('default')
  })
})
