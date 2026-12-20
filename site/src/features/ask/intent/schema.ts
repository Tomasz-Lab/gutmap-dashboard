// JSON Schema of the intent language for constrained decoding (issue #114). Only the subset
// grammar engines handle well: type, enum, const, anyOf, required, additionalProperties,
// minItems/maxItems, minimum/maximum, maxLength. No $ref, if/then or patternProperties.
import { MAX_OPS, MAX_REPLY } from './validate'
import {
  INTENT_FIELD_NAMES,
  RANGE_FIELDS,
  SET_FIELDS,
  SET_OPS,
  type RangeField,
  type SetField,
} from './types'
import { roundNice, type Vocabulary } from './vocabulary'

export type JsonSchema = Record<string, unknown>

export interface SchemaOptions {
  /**
   * `full` (default): every set field lists its allowed values as an `enum`.
   * `compact`: values are free strings, checked by `validateIntent` afterwards. Use it when the
   * full enums make the grammar too slow to compile or the prompt too long.
   */
  variant?: 'full' | 'compact'
  /** Maximum number of operations (default `MAX_OPS`). */
  maxOps?: number
}

function setBranch(vocab: Vocabulary, field: SetField, compact: boolean): JsonSchema {
  const values = vocab.sets[field].values
  return {
    type: 'object',
    properties: {
      op: { enum: [...SET_OPS] },
      field: { const: field },
      values: {
        type: 'array',
        minItems: 1,
        // Stops a repetition loop ("x", "x", "x", …) before it runs out of tokens.
        ...(values.length > 0 ? { maxItems: values.length } : {}),
        items: compact || values.length === 0 ? { type: 'string' } : { enum: values },
      },
    },
    required: ['op', 'field', 'values'],
    additionalProperties: false,
  }
}

function rangeBranch(vocab: Vocabulary, field: RangeField): JsonSchema {
  const extent = vocab.ranges[field].extent
  const bound: JsonSchema = { type: 'number' }
  if (extent) {
    // Rounded outwards so the true extent always fits.
    bound['minimum'] = Math.floor(roundNice(extent.min))
    bound['maximum'] = Math.ceil(roundNice(extent.max))
  }
  return {
    type: 'object',
    properties: {
      op: { const: 'range' },
      field: { const: field },
      min: bound,
      max: bound,
      includeUnknown: { type: 'boolean' },
    },
    required: ['op', 'field'],
    additionalProperties: false,
  }
}

/**
 * JSON Schema (draft 2020-12 subset) of `{ ops, reply }` for the loaded data: one `anyOf`
 * branch per set field (its values as an enum), per range field (bounds from the data) plus
 * `clear` and `reset`. `validateIntent` is still required: engines may ignore parts of it.
 */
export function buildIntentSchema(vocab: Vocabulary, options: SchemaOptions = {}): JsonSchema {
  const compact = options.variant === 'compact'
  const branches: JsonSchema[] = [
    ...SET_FIELDS.map((f) => setBranch(vocab, f, compact)),
    ...RANGE_FIELDS.map((f) => rangeBranch(vocab, f)),
    {
      type: 'object',
      properties: { op: { const: 'clear' }, field: { enum: [...INTENT_FIELD_NAMES] } },
      required: ['op', 'field'],
      additionalProperties: false,
    },
    {
      type: 'object',
      properties: { op: { const: 'reset' } },
      required: ['op'],
      additionalProperties: false,
    },
  ]
  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    title: 'gutMAP filter intent',
    type: 'object',
    properties: {
      ops: { type: 'array', maxItems: options.maxOps ?? MAX_OPS, items: { anyOf: branches } },
      reply: { type: 'string', maxLength: MAX_REPLY },
    },
    required: ['ops', 'reply'],
    additionalProperties: false,
  }
}
