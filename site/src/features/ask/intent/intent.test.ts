import { describe, expect, it } from 'vitest'
import type { FilterState } from '../../../engine'
import { sanitizeFilters } from '../../../state/urlFilters'
import { syntheticVocabulary } from './__fixtures__/synthetic'
import {
  applyOps,
  buildIntentSchema,
  describeOps,
  INTENT_FIELDS,
  parseNumber,
  resolveValue,
  stateToOps,
  validateIntent,
  namedValues,
  vocabularyHints,
  type Op,
} from './index'

const vocab = syntheticVocabulary()
const EUROPE = ['AUT', 'DEU', 'DNK', 'ESP', 'FIN', 'FRA', 'GBR', 'ITA', 'NLD', 'SWE']

/** Validates and applies raw output on top of `state`. */
function run(raw: unknown, state: FilterState = {}) {
  const result = validateIntent(raw, vocab)
  return { ...result, state: applyOps(state, result.ops, vocab) }
}

describe('createVocabulary', () => {
  it('maps continents to the countries in the data', () => {
    expect([...vocab.continentCountries.get('Europe')!].sort()).toEqual(EUROPE)
    expect(vocab.sets.continent.values).toEqual([
      'Africa',
      'Asia',
      'Europe',
      'North America',
      'South America',
      'Oceania',
    ])
  })

  it('maps health groups to the labels in the data', () => {
    expect(vocab.groupLabels.get('gi_ibd')).toEqual([
      "Crohn's disease",
      'inflammatory bowel disease',
      'liver cirrhosis',
      'ulcerative colitis',
    ])
    expect(vocab.groupLabels.has('unknown')).toBe(false)
  })

  it('labels studies with their dataset name', () => {
    expect(vocab.sets.study.labels.get('PRJSYN0005')).toBe('SynthStudy05_2022 (PRJSYN0005)')
  })
})

describe('validateIntent', () => {
  it('accepts canonical output', () => {
    const r = validateIntent(
      { ops: [{ op: 'set', field: 'country', values: ['DEU'] }], reply: 'ok' },
      vocab,
    )
    expect(r).toEqual({
      ok: true,
      ops: [{ op: 'set', field: 'country', values: ['DEU'] }],
      reply: 'ok',
      errors: [],
    })
  })

  it('parses JSON text, also inside a Markdown fence', () => {
    const text = '```json\n{"ops":[{"op":"reset"}],"reply":""}\n```'
    expect(validateIntent(text, vocab).ops).toEqual([{ op: 'reset' }])
    expect(validateIntent('{"ops":[', vocab)).toMatchObject({ ok: false, ops: [] })
  })

  it('accepts a bare list of operations', () => {
    expect(validateIntent([{ op: 'reset' }], vocab)).toMatchObject({ ok: true })
  })

  it('maps names, aliases and case to canonical values', () => {
    const r = validateIntent(
      {
        ops: [
          { op: 'set', field: 'country', values: ['germany', 'UK', 'American', 'jpn'] },
          { op: 'set', field: 'sex', values: ['Women'] },
          { op: 'set', field: 'health', values: ['IBD', 'T2D', 'Crohn’s disease'] },
          { op: 'set', field: 'study', values: ['SynthStudy05_2022', 'prjsyn0007'] },
          { op: 'set', field: 'continent', values: ['european'] },
          { op: 'set', field: 'health_group', values: ['Cancer'] },
          { op: 'set', field: 'antibiotics', values: ['antibiotic-free'] },
        ],
      },
      vocab,
    )
    expect(r.errors).toEqual([])
    expect(r.ops).toEqual([
      { op: 'set', field: 'country', values: ['DEU', 'GBR', 'USA', 'JPN'] },
      { op: 'set', field: 'sex', values: ['female'] },
      {
        op: 'set',
        field: 'health',
        values: [
          "Crohn's disease",
          'ulcerative colitis',
          'inflammatory bowel disease',
          'type 2 diabetes',
        ],
      },
      { op: 'set', field: 'study', values: ['PRJSYN0005', 'PRJSYN0007'] },
      { op: 'set', field: 'continent', values: ['Europe'] },
      { op: 'set', field: 'health_group', values: ['cancer'] },
      { op: 'set', field: 'antibiotics', values: ['no'] },
    ])
  })

  it('accepts common field-name variants', () => {
    const r = validateIntent(
      {
        ops: [
          { op: 'set', field: 'country_iso3', values: ['DEU'] },
          { op: 'range', field: 'read_count', min: '10M' },
        ],
      },
      vocab,
    )
    expect(r.ops).toEqual([
      { op: 'set', field: 'country', values: ['DEU'] },
      { op: 'range', field: 'depth', min: 1e7 },
    ])
  })

  it('rejects unknown fields, operations and values with reasons', () => {
    const r = validateIntent(
      {
        ops: [
          { op: 'set', field: 'diet', values: ['vegan'] },
          { op: 'explode', field: 'sex' },
          { op: 'set', field: 'country', values: ['Atlantis', 'DEU'] },
          { op: 'set', field: 'country', values: ['Narnia'] },
          { op: 'range', field: 'sex', min: 1 },
          { op: 'set', field: 'age', values: ['old'] },
          'nonsense',
        ],
      },
      vocab,
    )
    expect(r.ok).toBe(false)
    expect(r.ops).toEqual([{ op: 'set', field: 'country', values: ['DEU'] }])
    expect(r.errors).toEqual([
      'unknown field "diet"',
      'unknown operation "explode"',
      'country: unknown value "Atlantis"',
      'country: unknown value "Narnia"',
      'set country: no valid values, operation dropped',
      'range does not apply to the set field sex',
      'set does not apply to the range field age',
      'operation is not an object',
    ])
  })

  it('removes repeated values and repeated consecutive operations', () => {
    const r = validateIntent(
      {
        ops: [
          { op: 'set', field: 'sex', values: ['male', 'men', 'male'] },
          { op: 'set', field: 'sex', values: ['male'] },
          { op: 'reset' },
          { op: 'set', field: 'sex', values: ['male'] },
        ],
      },
      vocab,
    )
    expect(r.ops).toEqual([
      { op: 'set', field: 'sex', values: ['male'] },
      { op: 'reset' },
      { op: 'set', field: 'sex', values: ['male'] },
    ])
  })

  it('clamps ranges to the data and swaps reversed bounds', () => {
    const ops = (raw: Record<string, unknown>) =>
      validateIntent({ ops: [{ op: 'range', field: 'age', ...raw }] }, vocab)
    expect(ops({ min: -5, max: 200 }).ops).toEqual([{ op: 'range', field: 'age' }])
    expect(ops({ min: 0, max: 17 }).ops).toEqual([{ op: 'range', field: 'age', max: 17 }])
    expect(ops({ min: 65, max: 90 }).ops).toEqual([{ op: 'range', field: 'age', min: 65 }])
    const swapped = ops({ min: 60, max: 20 })
    expect(swapped.ops).toEqual([{ op: 'range', field: 'age', min: 20, max: 60 }])
    expect(swapped.errors).toEqual(['age: min > max, bounds swapped'])
    const outside = ops({ min: 120 })
    expect(outside.ops).toEqual([])
    expect(outside.errors[0]).toMatch(/outside the data/)
    expect(ops({ min: 'old' }).ops).toEqual([])
    expect(ops({ min: 60, includeUnknown: true }).ops).toEqual([
      { op: 'range', field: 'age', min: 60, includeUnknown: true },
    ])
  })

  it('caps the number of operations', () => {
    const many = Array.from({ length: 40 }, () => ({ op: 'clear', field: 'sex' }))
    const r = validateIntent({ ops: many }, vocab)
    expect(r.ops).toHaveLength(1)
    expect(r.errors).toEqual(['more than 16 operations, the rest dropped'])
  })

  it('treats a reply without operations as a valid answer that changes nothing', () => {
    expect(validateIntent({ reply: 'I can only set filters.' }, vocab)).toEqual({
      ok: true,
      ops: [],
      reply: 'I can only set filters.',
      errors: [],
    })
  })
})

describe('parseNumber', () => {
  it('reads numbers, numeric text and magnitude suffixes', () => {
    expect(parseNumber(5)).toBe(5)
    expect(parseNumber('10M')).toBe(1e7)
    expect(parseNumber('2.5k')).toBe(2500)
    expect(parseNumber('1e6')).toBe(1e6)
    expect(parseNumber('2,000,000')).toBe(2e6)
    expect(parseNumber('ten')).toBeNull()
    expect(parseNumber(Number.NaN)).toBeNull()
    expect(parseNumber(null)).toBeNull()
  })
})

describe('applyOps', () => {
  const op = (o: Op) => o

  it('sets, adds and removes values as a diff on the current state', () => {
    const start: FilterState = { sex: { kind: 'set', values: ['female'] } }
    const next = applyOps(
      start,
      [
        op({ op: 'set', field: 'country', values: ['DEU', 'FRA'] }),
        op({ op: 'add', field: 'country', values: ['ITA', 'DEU'] }),
        op({ op: 'remove', field: 'country', values: ['FRA'] }),
      ],
      vocab,
    )
    expect(next).toEqual({
      sex: { kind: 'set', values: ['female'] },
      country_iso3: { kind: 'set', values: ['DEU', 'ITA'] },
    })
    expect(start).toEqual({ sex: { kind: 'set', values: ['female'] } })
  })

  it('expands continents and health groups', () => {
    const next = applyOps(
      {},
      [
        op({ op: 'set', field: 'continent', values: ['Europe'] }),
        op({ op: 'set', field: 'health_group', values: ['healthy'] }),
      ],
      vocab,
    )
    expect([...(next['country_iso3'] as { values: string[] }).values].sort()).toEqual(EUROPE)
    expect(next['health_label']).toEqual({ kind: 'set', values: ['control', 'healthy'] })
  })

  it('excludes values and keeps unknown in the complement', () => {
    const next = applyOps({}, [op({ op: 'exclude', field: 'antibiotics', values: ['yes'] })], vocab)
    expect(next).toEqual({ antibiotics: { kind: 'set', values: ['no', 'unknown'] } })
  })

  it('removing from a field without a filter excludes', () => {
    const next = applyOps({}, [op({ op: 'remove', field: 'sex', values: ['male'] })], vocab)
    expect(next).toEqual({ sex: { kind: 'set', values: ['female', 'unknown'] } })
  })

  it('removing the last value clears the field', () => {
    const start: FilterState = { sex: { kind: 'set', values: ['male'] } }
    expect(applyOps(start, [op({ op: 'remove', field: 'sex', values: ['male'] })], vocab)).toEqual(
      {},
    )
  })

  it('replaces ranges, excluding unknown by default', () => {
    const start: FilterState = {
      age_years: { kind: 'range', min: 20, max: 40, includeUnknown: true },
    }
    expect(applyOps(start, [op({ op: 'range', field: 'age', min: 60 })], vocab)).toEqual({
      age_years: { kind: 'range', min: 60, includeUnknown: false },
    })
    expect(
      applyOps(start, [op({ op: 'range', field: 'age', includeUnknown: true })], vocab),
    ).toEqual({})
    expect(applyOps({}, [op({ op: 'range', field: 'bmi' })], vocab)).toEqual({
      bmi: { kind: 'range', includeUnknown: false },
    })
  })

  it('clears fields and resets everything', () => {
    const start: FilterState = {
      sex: { kind: 'set', values: ['male'] },
      country_iso3: { kind: 'set', values: ['DEU'] },
    }
    expect(applyOps(start, [op({ op: 'clear', field: 'continent' })], vocab)).toEqual({
      sex: { kind: 'set', values: ['male'] },
    })
    expect(
      applyOps(
        start,
        [op({ op: 'reset' }), op({ op: 'set', field: 'sex', values: ['female'] })],
        vocab,
      ),
    ).toEqual({ sex: { kind: 'set', values: ['female'] } })
  })

  it('keeps filters on fields outside the intent language', () => {
    const start: FilterState = { diet: { kind: 'set', values: ['vegan'] } }
    const columns = {
      ...vocab.columns,
      diet: { name: 'diet', kind: 'cat' as const, values: ['vegan'] },
    }
    expect(applyOps(start, [], { ...vocab, columns })).toEqual(start)
  })
})

describe('invalid output never reaches the filters', () => {
  const junk: unknown[] = [
    undefined,
    null,
    42,
    'hello',
    '{"ops": 5}',
    { ops: [null, 1, 'x', [], {}] },
    { ops: [{ op: 'set', field: '__proto__', values: ['x'] }] },
    { ops: [{ op: 'set', field: 'constructor', values: ['x'] }] },
    { ops: [{ op: 'set', field: 'sex', values: [{ v: 1 }, null, ['female']] }] },
    { ops: [{ op: 'range', field: 'age', min: Number.POSITIVE_INFINITY }] },
    { ops: [{ op: 'range', field: 'age', min: '1e999' }] },
    { ops: [{ op: 'add', field: 'country', values: 'DEU' }] },
    { ops: [{ op: 'set', field: 'country', values: ['DEU'], extra: 'x' }], reply: 7 },
  ]

  it.each(junk.map((j) => [JSON.stringify(j) ?? String(j), j]))(
    'leaves a sanitised state for %s',
    (_name, raw) => {
      const { state } = run(raw)
      expect(sanitizeFilters(state, vocab.columns)).toBe(state)
      const allowed = new Set<string>(Object.values(INTENT_FIELDS).map((f) => f.target))
      for (const field of Object.keys(state)) expect(allowed.has(field)).toBe(true)
    },
  )

  it('random operations always produce a sanitised state', () => {
    let seed = 7
    const rand = () => {
      seed = (seed * 1103515245 + 12345) % 2 ** 31
      return seed / 2 ** 31
    }
    const pick = <T>(xs: readonly T[]) => xs[Math.floor(rand() * xs.length)]!
    const fields = [...Object.keys(INTENT_FIELDS), 'diet', 'age_years', '']
    const values = ['DEU', 'Europe', 'IBD', 'male', 'x', 'unknown', 'yes', 'PRJSYN0001', '']
    const opsNames = ['set', 'add', 'remove', 'exclude', 'range', 'clear', 'reset', 'bad']
    let state: FilterState = {}
    for (let i = 0; i < 500; i++) {
      const raw = {
        ops: Array.from({ length: 1 + Math.floor(rand() * 4) }, () => ({
          op: pick(opsNames),
          field: pick(fields),
          values: [pick(values), pick(values)],
          min: rand() < 0.5 ? rand() * 200 - 50 : undefined,
          max: rand() < 0.5 ? rand() * 200 : undefined,
          includeUnknown: rand() < 0.5,
        })),
      }
      state = run(raw, state).state
      expect(sanitizeFilters(state, vocab.columns)).toBe(state)
    }
  })
})

describe('stateToOps', () => {
  it('replays a state', () => {
    const state: FilterState = {
      sex: { kind: 'set', values: ['female'] },
      age_years: { kind: 'range', min: 60, includeUnknown: false },
      bmi: { kind: 'range', max: 25, includeUnknown: true },
      read_count: { kind: 'range', includeUnknown: true },
    }
    const ops = stateToOps(state)
    expect(ops).toEqual([
      { op: 'reset' },
      { op: 'set', field: 'sex', values: ['female'] },
      { op: 'range', field: 'age', min: 60 },
      { op: 'range', field: 'bmi', max: 25, includeUnknown: true },
    ])
    const { read_count: _noFilter, ...active } = state
    expect(applyOps({ diet: { kind: 'set', values: ['x'] } }, ops, vocab)).toEqual(active)
  })
})

describe('buildIntentSchema', () => {
  it('has one branch per set field with its values, ranges with data bounds', () => {
    const schema = buildIntentSchema(vocab) as {
      properties: { ops: { items: { anyOf: { properties: Record<string, unknown> }[] } } }
    }
    const branches = schema.properties.ops.items.anyOf
    expect(branches).toHaveLength(12)
    const country = branches.find(
      (b) => (b.properties['field'] as { const?: string }).const === 'country',
    )!
    expect((country.properties['values'] as { items: { enum: string[] } }).items.enum).toHaveLength(
      27,
    )
    const bmi = branches.find((b) => (b.properties['field'] as { const?: string }).const === 'bmi')!
    expect(bmi.properties['min']).toEqual({ type: 'number', minimum: 15, maximum: 39 })
    const text = JSON.stringify(schema)
    expect(text).not.toMatch(/"\$ref"|"if"|patternProperties/)
  })

  it('has a compact variant without value enums', () => {
    const full = JSON.stringify(buildIntentSchema(vocab))
    const compact = JSON.stringify(buildIntentSchema(vocab, { variant: 'compact' }))
    expect(compact).not.toContain('PRJSYN0001')
    expect(compact.length).toBeLessThan(full.length)
    // Sizes on the synthetic data (4.5 kB / 3.1 kB), documented in docs/architecture.md.
    expect(full.length).toBeLessThan(5000)
    expect(compact.length).toBeLessThan(3500)
  })
})

describe('namedValues', () => {
  const vocab = syntheticVocabulary()
  const named = (q: string) => namedValues(vocab, q).map((m) => `${m.field}:${m.values.join('|')}`)

  it('finds values by name and alias, longest phrase first, plurals included', () => {
    expect(named('IBD patients from the US')).toEqual([
      "health:Crohn's disease|ulcerative colitis|inflammatory bowel disease",
      'country:USA',
    ])
    expect(named('Diabetics')).toEqual(['health:type 1 diabetes|type 2 diabetes'])
    expect(named('COVID-19 samples')).toEqual(['health:COVID-19'])
    expect(named('Infectious diseases')).toEqual(['health_group:infection'])
    expect(named('healthy women')).toEqual(['health:healthy|control', 'sex:female'])
    // A study by its name without the year.
    expect(named('SynthStudy12')).toEqual(['study:PRJSYN0012'])
  })

  it('ignores filler words and "us" as a pronoun', () => {
    expect(named('show us all the samples')).toEqual([])
  })
})

describe('vocabularyHints', () => {
  it('lists everything without a question', () => {
    const text = vocabularyHints(vocab)
    expect(text).toContain('DEU Germany (german, deutschland)')
    expect(text).toContain('Europe = ')
    expect(text).toContain(
      "IBD = Crohn's disease + ulcerative colitis + inflammatory bowel disease",
    )
    expect(text).toContain('children/child = age max 17')
    expect(text).toContain('PRJSYN0005 SynthStudy05_2022')
    expect(text).toContain('bmi: number in kg/m², data 15–38.3')
    expect(text).toContain('depth: number in reads, data 327286–870101277')
  })

  it('states only synonyms the validator resolves the same way', () => {
    const line = vocabularyHints(vocab)
      .split('\n')
      .find((l) => l.startsWith('Health synonyms: '))!
    const entries = line.slice('Health synonyms: '.length).split('; ')
    expect(entries.length).toBeGreaterThan(20)
    for (const entry of entries) {
      const [alias, labels] = entry.split(' = ') as [string, string]
      expect(resolveValue(vocab, 'health', alias), alias).toEqual(labels.split(' + '))
    }
    expect(line).not.toMatch(/(^|; )healthy = /)
  })

  it('keeps only the entries a question mentions', () => {
    const text = vocabularyHints(vocab, 'IBD samples from German kids')
    expect(text).toContain('DEU Germany')
    expect(text).not.toContain('FRA France')
    expect(text).toContain('IBD = ')
    expect(text).not.toContain('CRC = ')
    expect(text).toContain('children/child = age max 17')
    expect(text).not.toContain('Studies:')
    expect(text).toContain('Rules:')
    expect(text.length).toBeLessThan(vocabularyHints(vocab).length / 2)
  })
})

describe('describeOps', () => {
  it('describes operations in one deterministic sentence', () => {
    expect(describeOps([], vocab)).toBe('No filter changes.')
    expect(
      describeOps(
        [
          { op: 'reset' },
          { op: 'set', field: 'country', values: ['DEU', 'FRA'] },
          { op: 'range', field: 'age', min: 60 },
        ],
        vocab,
      ),
    ).toBe(
      'Cleared all filters, set Country to Germany or France and set Age to ≥ 60 (unknown excluded).',
    )
    expect(
      describeOps(
        [
          { op: 'exclude', field: 'antibiotics', values: ['yes'] },
          { op: 'add', field: 'health_group', values: ['gi_ibd'] },
          { op: 'remove', field: 'study', values: ['PRJSYN0005'] },
          { op: 'range', field: 'depth', min: 1e7, includeUnknown: true },
          { op: 'clear', field: 'sex' },
        ],
        vocab,
      ),
    ).toBe(
      'Set Antibiotics to all except Yes, added IBD, gastrointestinal & liver to Health group, removed SynthStudy05_2022 (PRJSYN0005) from Study, set Depth to ≥ 10M (unknown included) and cleared Sex.',
    )
  })
})
