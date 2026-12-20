// Vocabulary of the synthetic dataset, for tests and the eval (see synthetic.json).
import type { ColumnInfo } from '../../../../worker/protocol'
import { createVocabulary, type Vocabulary, type VocabularyLookups } from '../vocabulary'
import data from './synthetic.json'

export const SYNTHETIC_COLUMNS = data.columns as ColumnInfo[]
export const SYNTHETIC_LOOKUPS: VocabularyLookups = {
  countries: data.countries,
  health: data.health,
}

export function syntheticVocabulary(): Vocabulary {
  return createVocabulary(SYNTHETIC_COLUMNS, SYNTHETIC_LOOKUPS)
}
