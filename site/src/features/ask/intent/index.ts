// Ask: filter intents (issue #114). Pure TypeScript, no React; see docs/architecture.md.
export * from './types'
export { AGE_WORDS, type AgeWord } from './aliases'
export {
  createVocabulary,
  resolveValue,
  type Vocabulary,
  type VocabularyLookups,
} from './vocabulary'
export { buildIntentSchema, type JsonSchema, type SchemaOptions } from './schema'
export { MAX_OPS, MAX_REPLY, parseNumber, validateIntent, type ValidationResult } from './validate'
export { applyOps, expandValues, stateToOps } from './apply'
export { namedLine, namedValues, vocabularyHints, type HintOptions, type NamedValue } from './hints'
export { describeOps } from './describe'
