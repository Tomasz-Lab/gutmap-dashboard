import { describe, expect, it } from 'vitest'
import { buildRequest } from '../conversation'
import { buildIntentSchema } from '../intent'
import { syntheticVocabulary } from '../intent/__fixtures__/synthetic'
import { buildMessages } from './prompt'

const vocab = syntheticVocabulary()
const schema = buildIntentSchema(vocab)

describe('buildMessages', () => {
  it('sends the instructions with hints, the history and the current filters', () => {
    const turns = [
      { question: 'women from Germany', output: '{"ops":[]}', confirmation: 'Set Sex to Female.' },
    ]
    const filters = { sex: { kind: 'set' as const, values: ['female'] } }
    const messages = buildMessages(buildRequest('now only men', turns, filters, vocab, schema))
    expect(messages.map((m) => m.role)).toEqual(['system', 'user', 'assistant', 'user'])
    expect(messages[0]!.content).toContain('Answer with JSON only')
    expect(messages[0]!.content).toContain('DEU Germany')
    expect(messages[1]!.content).toBe('Question: women from Germany')
    expect(messages[2]!.content).toBe('{"ops":[]}')
    // Named values come from this question only, next to it ("women" is not repeated).
    expect(messages[3]!.content).toBe(
      'Current filters: [{"op":"set","field":"sex","values":["female"]}]\nNamed in the question (exact values to use): "men" -> sex: male\nQuestion: now only men',
    )
    expect(messages[0]!.content).not.toContain('Named in the question (exact')
  })

  it('leaves out earlier turns without an answer', () => {
    const turns = [{ question: 'x', output: '', confirmation: '' }]
    const messages = buildMessages(buildRequest('y', turns, {}, vocab, schema))
    expect(messages.map((m) => m.role)).toEqual(['system', 'user'])
  })

  it('says "none" without filters', () => {
    const messages = buildMessages(buildRequest('hi', [], {}, vocab, schema))
    expect(messages.at(-1)!.content).toBe('Current filters: none\nQuestion: hi')
  })
})
