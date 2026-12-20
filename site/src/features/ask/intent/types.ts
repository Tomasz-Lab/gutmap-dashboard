// Filter intents: the small operation language an Ask model may produce (issue #114).
// Pure types, no React. See docs/architecture.md ("Ask: filter intents").

/**
 * Fields of the intent language and the filter field each one writes.
 * `continent` and `health_group` are shorthands: they expand to the countries of the continent
 * (`country_iso3`) and the labels of the group (`health_label`), like the sidebar does.
 */
export const INTENT_FIELDS = {
  age: { target: 'age_years', kind: 'range', label: 'Age' },
  sex: { target: 'sex', kind: 'set', label: 'Sex' },
  bmi: { target: 'bmi', kind: 'range', label: 'BMI' },
  country: { target: 'country_iso3', kind: 'set', label: 'Country' },
  continent: { target: 'country_iso3', kind: 'set', label: 'Continent' },
  health: { target: 'health_label', kind: 'set', label: 'Health state' },
  health_group: { target: 'health_label', kind: 'set', label: 'Health group' },
  antibiotics: { target: 'antibiotics', kind: 'set', label: 'Antibiotics' },
  study: { target: 'study_accession', kind: 'set', label: 'Study' },
  depth: { target: 'read_count', kind: 'range', label: 'Depth' },
} as const satisfies Record<string, { target: string; kind: 'set' | 'range'; label: string }>

export type IntentField = keyof typeof INTENT_FIELDS
export type SetField = {
  [K in IntentField]: (typeof INTENT_FIELDS)[K]['kind'] extends 'set' ? K : never
}[IntentField]
export type RangeField = Exclude<IntentField, SetField>

export const INTENT_FIELD_NAMES = Object.keys(INTENT_FIELDS) as IntentField[]
export const SET_FIELDS = INTENT_FIELD_NAMES.filter(
  (f): f is SetField => INTENT_FIELDS[f].kind === 'set',
)
export const RANGE_FIELDS = INTENT_FIELD_NAMES.filter(
  (f): f is RangeField => INTENT_FIELDS[f].kind === 'range',
)

/**
 * Set-field operations, applied to the current selection of the field:
 * - `set`: select exactly these values;
 * - `add` / `remove`: add to / take from the selection (`remove` on a field without a filter
 *   behaves like `exclude`);
 * - `exclude`: everything except these values (`unknown` stays selected unless excluded).
 */
export type SetOpName = 'set' | 'add' | 'remove' | 'exclude'
export const SET_OPS: readonly SetOpName[] = ['set', 'add', 'remove', 'exclude']

export interface SetOp {
  op: SetOpName
  field: SetField
  /** Canonical dictionary values (ISO3 codes, health labels, group ids, accessions, …). */
  values: string[]
}

/**
 * Replaces the field's range. Missing bounds are open; bounds are inclusive.
 * `includeUnknown` defaults to `false`: a model-set range keeps only known values.
 */
export interface RangeOp {
  op: 'range'
  field: RangeField
  min?: number
  max?: number
  includeUnknown?: boolean
}

/** Removes the filter of one field (`continent` clears `country`, `health_group` clears `health`). */
export interface ClearOp {
  op: 'clear'
  field: IntentField
}

/** Removes all filters. */
export interface ResetOp {
  op: 'reset'
}

export type Op = SetOp | RangeOp | ClearOp | ResetOp

/** What the model returns: operations applied in order, plus an optional short reply. */
export interface Intent {
  ops: Op[]
  reply?: string
}
