// P8.1 spike (#111): ~25 English questions with the expected filter state, the prompt, the
// JSON schema for constrained decoding and the scorer. Plain ES module, no dependencies, so the
// same file runs in the browser bench pages and in Node.
//
// Two output formats are compared (both spike formats, not the P8.4 intent schema):
// - `patch`: one object with a key per changed field, e.g. {"sex": ["male"], "reply": "..."}.
// - `ops`: an ordered list of operations, e.g. {"ops": [{"op": "add", "field": "sex", ...}]}.
// The harness applies the output to the current state and compares the resulting state with the
// expected one.

export const RANGE_FIELDS = ['age_years', 'bmi', 'read_count']
export const SET_FIELDS = ['country_iso3', 'continent', 'sex', 'antibiotics', 'health_label']
export const ALL_FIELDS = [...SET_FIELDS, ...RANGE_FIELDS]

/** Build the vocabulary from the pipeline lookups (`site/public/data/*.json`). */
export function buildVocab({ countries, health }) {
  return {
    countries: countries.map((c) => ({ iso3: c.iso3, name: c.name, continent: c.continent })),
    continents: [...new Set(countries.map((c) => c.continent))].sort(),
    sex: ['female', 'male', 'unknown'],
    antibiotics: ['yes', 'no', 'unknown'],
    healthGroups: health.groups,
    healthLabels: health.labels.map((l) => ({ label: l.label, group: l.group })),
  }
}

/** JSON schema of the patch; enums come from the dictionaries, so values are always valid. */
export function patchSchema(vocab) {
  const strArr = (values) => ({ type: 'array', items: { type: 'string', enum: values } })
  const range = {
    type: 'object',
    properties: {
      min: { type: ['number', 'null'] },
      max: { type: ['number', 'null'] },
      include_unknown: { type: 'boolean' },
    },
    required: ['min', 'max'],
    additionalProperties: false,
  }
  return {
    type: 'object',
    properties: {
      reset: { type: 'boolean' },
      clear: strArr(ALL_FIELDS),
      country_iso3: strArr(vocab.countries.map((c) => c.iso3)),
      continent: strArr([...vocab.continents, 'unknown']),
      sex: strArr(vocab.sex),
      antibiotics: strArr(vocab.antibiotics),
      health_label: strArr(vocab.healthLabels.map((l) => l.label)),
      age_years: range,
      bmi: range,
      read_count: range,
      reply: { type: 'string' },
    },
    required: ['reply'],
    additionalProperties: false,
  }
}

/** JSON schema of the ops format: any order, explicit set / add / remove / range / clear / reset. */
export function opsSchema(vocab) {
  const one = (v) => ({ type: 'string', enum: [v] })
  const values = {
    country_iso3: vocab.countries.map((c) => c.iso3),
    continent: [...vocab.continents, 'unknown'],
    sex: vocab.sex,
    antibiotics: vocab.antibiotics,
    health_label: vocab.healthLabels.map((l) => l.label),
  }
  const setOps = SET_FIELDS.map((field) => ({
    type: 'object',
    properties: {
      op: { type: 'string', enum: ['set', 'add', 'remove'] },
      field: one(field),
      values: { type: 'array', items: { type: 'string', enum: values[field] } },
    },
    required: ['op', 'field', 'values'],
    additionalProperties: false,
  }))
  const rangeOp = {
    type: 'object',
    properties: {
      op: one('range'),
      field: { type: 'string', enum: RANGE_FIELDS },
      min: { type: ['number', 'null'] },
      max: { type: ['number', 'null'] },
      include_unknown: { type: 'boolean' },
    },
    required: ['op', 'field', 'min', 'max'],
    additionalProperties: false,
  }
  const clearOp = {
    type: 'object',
    properties: { op: one('clear'), field: { type: 'string', enum: ALL_FIELDS } },
    required: ['op', 'field'],
    additionalProperties: false,
  }
  const resetOp = {
    type: 'object',
    properties: { op: one('reset') },
    required: ['op'],
    additionalProperties: false,
  }
  return {
    type: 'object',
    properties: {
      ops: { type: 'array', items: { anyOf: [...setOps, rangeOp, clearOp, resetOp] } },
      reply: { type: 'string' },
    },
    required: ['ops', 'reply'],
    additionalProperties: false,
  }
}

export const schemaFor = (vocab, format) =>
  format === 'ops' ? opsSchema(vocab) : patchSchema(vocab)

const PATCH_RULES = `Reply ONLY with a JSON object that changes the current filters.

Rules:
- Omit every field the question does not mention. Never invent ranges or values.
- Output only the fields that change. A list replaces the whole field, so to ADD values repeat the current ones.
- "clear": list of fields to remove. "reset": true removes all filters before applying the rest.`

const OPS_RULES = `Reply ONLY with JSON: {"ops": [operations], "reply": "..."}. Operations:
- {"op": "set", "field": F, "values": [...]} replaces the values of a list field F.
- {"op": "add", "field": F, "values": [...]} adds values to F; {"op": "remove", ...} removes them.
- {"op": "range", "field": "age_years"|"bmi"|"read_count", "min": number|null, "max": number|null, "include_unknown": boolean (optional)}.
- {"op": "clear", "field": F} removes one filter; {"op": "reset"} removes all filters.

Rules:
- One operation per field the question mentions, in any order. Never touch other fields.`

export function systemPrompt(vocab, format = 'patch') {
  const countries = vocab.countries.map((c) => `${c.iso3}=${c.name}`).join(', ')
  const groups = new Map(vocab.healthGroups.map((g) => [g.id, g.label]))
  const byGroup = {}
  for (const l of vocab.healthLabels) (byGroup[l.group] ??= []).push(l.label)
  const health = Object.entries(byGroup)
    .map(([g, labels]) => `- ${groups.get(g) ?? g}: ${labels.map((l) => `"${l}"`).join(', ')}`)
    .join('\n')
  return `You set filters on a dashboard of human gut metagenome samples. ${format === 'ops' ? OPS_RULES : PATCH_RULES}

Filter fields:
- country_iso3: list of ISO3 codes. Codes: ${countries}.
- continent: list of ${vocab.continents.join(', ')}.
- sex: list of "female", "male", "unknown".
- antibiotics (antibiotic use): list of "yes", "no", "unknown".
- health_label: list of health states, grouped:
${health}
- age_years (years), bmi (kg/m2), read_count (sequencing depth, number of reads): {"min": number|null, "max": number|null, "include_unknown": boolean}. null = open bound. include_unknown keeps samples with a missing value.

Vocabulary:
- "IBD" means Crohn's disease, ulcerative colitis and inflammatory bowel disease. "healthy" means "healthy" and "control".
- Adults: age min 18. Children: age max 17. Elderly: age min 65. "under N": max N. "over N": min N.
- "reply": one short sentence saying what you set. Never give sample counts.`
}

export function userMessage(state, question, hints = '') {
  return `Current filters: ${JSON.stringify(state)}\n${hints}Question: ${question}`
}

// Generic aliases for the deterministic hint pass (what P8.4 "vocabulary hints" would provide).
const COUNTRY_ALIASES = {
  USA: ['usa', 'us', 'america', 'american', 'united states'],
  GBR: ['uk', 'britain', 'british', 'england', 'united kingdom'],
  KOR: ['korea', 'korean'],
  DEU: ['german'],
  CHN: ['chinese'],
  JPN: ['japanese'],
  DNK: ['danish'],
  SWE: ['swedish'],
  FIN: ['finnish'],
  ITA: ['italian'],
  FRA: ['french'],
  ESP: ['spanish'],
  NLD: ['dutch', 'holland'],
}
const HEALTH_ALIASES = {
  "Crohn's disease": ['crohn', 'ibd'],
  'ulcerative colitis': ['colitis', 'uc', 'ibd'],
  'inflammatory bowel disease': ['ibd', 'inflammatory bowel'],
  'type 2 diabetes': ['t2d', 'type 2 diabetes', 'type ii diabetes'],
  'type 1 diabetes': ['t1d', 'type 1 diabetes'],
  obesity: ['obese', 'obesity'],
  overweight: ['overweight'],
  'COVID-19': ['covid', 'sars-cov-2'],
  'HIV infection': ['hiv'],
  "Parkinson's disease": ['parkinson'],
  'multiple sclerosis': ['multiple sclerosis'],
  'colorectal cancer': ['colorectal cancer', 'crc', 'colon cancer', 'colorectal'],
  'colorectal adenoma': ['adenoma'],
  'preterm infant': ['preterm', 'premature'],
  'healthy preterm infant': ['preterm', 'premature'],
  healthy: ['healthy', 'control'],
  control: ['healthy', 'control'],
}
const SEX_ALIASES = {
  female: ['women', 'woman', 'female', 'girls'],
  male: ['men', 'man', 'male', 'boys'],
}

/** Deterministic hint line: dictionary values whose name or alias appears in the question. */
export function hintsFor(vocab, question) {
  const q = ` ${question.toLowerCase().replace(/[?!.,']/g, ' ')} `
  const has = (w) => q.includes(` ${w.trim().replace(/'/g, ' ')} `) // whole words
  const found = {}
  const add = (field, value) => (found[field] ??= new Set()).add(value)
  for (const c of vocab.countries)
    if (has(c.name.toLowerCase()) || (COUNTRY_ALIASES[c.iso3] ?? []).some(has))
      add('country_iso3', c.iso3)
  for (const c of vocab.continents) if (has(c.toLowerCase())) add('continent', c)
  for (const l of vocab.healthLabels.filter((x) => x.label !== 'unknown'))
    if (has(l.label.toLowerCase()) || (HEALTH_ALIASES[l.label] ?? []).some(has))
      add('health_label', l.label)
  for (const [v, words] of Object.entries(SEX_ALIASES)) if (words.some(has)) add('sex', v)
  if (/antibiotic/.test(q)) add('antibiotics', /\bno\b|without|never|free/.test(q) ? 'no' : 'yes')
  const parts = Object.entries(found).map(([f, v]) => `${f}: ${[...v].join(', ')}`)
  return parts.length
    ? `Matched values (use them if the question asks for them): ${parts.join('; ')}\n`
    : ''
}

// ---------------------------------------------------------------------------------------------
// Cases. `state` is the filter state before the turn, `history` earlier turns (multi-turn),
// (question + the JSON the model answered), `expect` the state after it. Range bounds may be [lo, hi] = any value in that interval.

const r = (min, max, include_unknown = true) => ({ min, max, include_unknown })

export const CASES = [
  { id: 'country', q: 'Show me samples from Germany', expect: { country_iso3: ['DEU'] } },
  { id: 'sex', q: 'Only women', expect: { sex: ['female'] } },
  { id: 'kids', q: 'Children under 10', expect: { age_years: r(null, [9, 10]) } },
  {
    id: 'crohn-usa',
    q: "Crohn's disease patients from the USA",
    expect: { health_label: ["Crohn's disease"], country_iso3: ['USA'] },
  },
  {
    id: 'ibd',
    q: 'IBD samples',
    expect: {
      health_label: ["Crohn's disease", 'inflammatory bowel disease', 'ulcerative colitis'],
    },
  },
  {
    id: 'healthy-adults-eu',
    q: 'Healthy adults in Europe',
    expect: { health_label: ['control', 'healthy'], age_years: r(18, null), continent: ['Europe'] },
  },
  {
    id: 't2d-cn-jp',
    q: 'Type 2 diabetes in China and Japan',
    expect: { health_label: ['type 2 diabetes'], country_iso3: ['CHN', 'JPN'] },
  },
  { id: 'bmi30', q: 'People with a BMI over 30', expect: { bmi: r([30, 30.01], null) } },
  { id: 'no-abx', q: 'Samples with no antibiotic use', expect: { antibiotics: ['no'] } },
  {
    id: 'crc',
    q: 'Colorectal cancer or adenoma',
    expect: { health_label: ['colorectal adenoma', 'colorectal cancer'] },
  },
  {
    id: 'elderly-fi',
    q: 'Elderly people over 65 from Finland',
    expect: { age_years: r([65, 66], null), country_iso3: ['FIN'] },
  },
  {
    id: 'depth',
    q: 'Samples sequenced deeper than 10 million reads',
    expect: { read_count: r([1e7, 1e7 + 1], null) },
  },
  {
    id: 'preterm',
    q: 'Preterm infants',
    expect: { health_label: ['healthy preterm infant', 'preterm infant'] },
  },
  {
    id: 'obese-men',
    q: 'Men aged 40 to 60 with obesity',
    expect: { sex: ['male'], age_years: r(40, 60), health_label: ['obesity'] },
  },
  {
    id: 'neuro',
    q: "Parkinson's or multiple sclerosis",
    expect: { health_label: ['multiple sclerosis', "Parkinson's disease"] },
  },
  { id: 'covid', q: 'COVID-19 patients', expect: { health_label: ['COVID-19'] } },
  { id: 'africa', q: 'Samples from Africa', expect: { continent: ['Africa'] } },
  {
    id: 'abx-dk-se',
    q: 'People who took antibiotics in Denmark or Sweden',
    expect: { antibiotics: ['yes'], country_iso3: ['DNK', 'SWE'] },
  },
  {
    id: 'unknown-sex',
    q: 'Which samples have no sex recorded?',
    expect: { sex: ['unknown'] },
  },
  // ---- follow-ups (multi-turn) ----
  {
    id: 'mt-men',
    history: [
      ['Samples from Germany', { country_iso3: ['DEU'], reply: 'Showing samples from Germany.' }],
    ],
    state: { country_iso3: ['DEU'] },
    q: 'now only men',
    expect: { country_iso3: ['DEU'], sex: ['male'] },
  },
  {
    id: 'mt-add-healthy',
    history: [
      [
        'IBD',
        {
          health_label: ["Crohn's disease", 'inflammatory bowel disease', 'ulcerative colitis'],
          reply: 'Showing IBD samples.',
        },
      ],
    ],
    state: {
      health_label: ["Crohn's disease", 'inflammatory bowel disease', 'ulcerative colitis'],
    },
    q: 'also add healthy controls',
    expect: {
      health_label: [
        "Crohn's disease",
        'inflammatory bowel disease',
        'ulcerative colitis',
        'control',
        'healthy',
      ],
    },
  },
  {
    id: 'mt-clear-age',
    history: [
      [
        'adult women',
        { sex: ['female'], age_years: r(18, null), reply: 'Showing women aged 18 or older.' },
      ],
    ],
    state: { sex: ['female'], age_years: r(18, null) },
    q: 'remove the age filter',
    expect: { sex: ['female'] },
  },
  {
    id: 'mt-swap-country',
    history: [
      ['samples from the USA', { country_iso3: ['USA'], reply: 'Showing samples from the USA.' }],
    ],
    state: { country_iso3: ['USA'] },
    q: 'what about Canada instead?',
    expect: { country_iso3: ['CAN'] },
  },
  {
    id: 'mt-exclude-unknown',
    history: [
      [
        'BMI above 30 in the UK',
        { bmi: r(30, null), country_iso3: ['GBR'], reply: 'Showing UK samples with BMI 30+.' },
      ],
    ],
    state: { bmi: r(30, null), country_iso3: ['GBR'] },
    q: 'drop the samples where BMI is unknown',
    expect: { bmi: r(30, null, false), country_iso3: ['GBR'] },
  },
  {
    id: 'mt-reset',
    history: [
      [
        'women with type 2 diabetes',
        { sex: ['female'], health_label: ['type 2 diabetes'], reply: 'Showing women with T2D.' },
      ],
    ],
    state: { sex: ['female'], health_label: ['type 2 diabetes'] },
    q: 'start over',
    expect: {},
  },
  {
    id: 'mt-narrow-age',
    history: [
      [
        'healthy people in China',
        {
          health_label: ['control', 'healthy'],
          country_iso3: ['CHN'],
          reply: 'Showing healthy samples from China.',
        },
      ],
    ],
    state: { health_label: ['control', 'healthy'], country_iso3: ['CHN'] },
    q: 'only those between 20 and 30 years old',
    expect: { health_label: ['control', 'healthy'], country_iso3: ['CHN'], age_years: r(20, 30) },
  },
]

// ---------------------------------------------------------------------------------------------
// Apply + score

const isRangeEmpty = (f) => f.min == null && f.max == null && f.include_unknown !== false

/** Apply a model patch to a state; unknown keys / invalid values are dropped. */
export function applyPatch(state, patch) {
  let next = patch.reset ? {} : structuredClone(state)
  for (const f of patch.clear ?? []) delete next[f]
  for (const f of SET_FIELDS) {
    if (!Array.isArray(patch[f])) continue
    if (patch[f].length === 0) delete next[f]
    else next[f] = [...new Set(patch[f])]
  }
  for (const f of RANGE_FIELDS) {
    const p = patch[f]
    if (!p || typeof p !== 'object') continue
    const prev = next[f] ?? {}
    const v = {
      min: p.min ?? null,
      max: p.max ?? null,
      include_unknown: p.include_unknown ?? prev.include_unknown ?? true,
    }
    if (isRangeEmpty(v)) delete next[f]
    else next[f] = v
  }
  return next
}

// A lower bound of 0 is the same as an open one (age, BMI and depth are never negative).
/** Turn a patch into ops (few-shot and history turns are written once, as patches). */
export function patchToOps(patch) {
  const ops = []
  if (patch.reset) ops.push({ op: 'reset' })
  for (const field of patch.clear ?? []) ops.push({ op: 'clear', field })
  for (const field of SET_FIELDS)
    if (patch[field]) ops.push({ op: 'set', field, values: patch[field] })
  for (const field of RANGE_FIELDS)
    if (patch[field]) ops.push({ op: 'range', field, ...patch[field] })
  return { ops, reply: patch.reply }
}

/** Apply an ops output to a state; unknown ops are ignored. */
export function applyOps(state, out) {
  let next = structuredClone(state)
  for (const o of Array.isArray(out.ops) ? out.ops : []) {
    if (o?.op === 'reset') next = {}
    else if (o?.op === 'clear') delete next[o.field]
    else if (o?.op === 'range' && RANGE_FIELDS.includes(o.field))
      next = applyPatch(next, { [o.field]: o })
    else if (SET_FIELDS.includes(o?.field) && Array.isArray(o.values)) {
      const cur = next[o.field] ?? []
      const vals =
        o.op === 'add'
          ? [...cur, ...o.values]
          : o.op === 'remove'
            ? cur.filter((v) => !o.values.includes(v))
            : o.values
      next = applyPatch(next, { [o.field]: vals })
    }
  }
  return next
}

export const applyOutput = (state, out, format) =>
  format === 'ops' ? applyOps(state, out) : applyPatch(state, out)

const boundOk = (got, want, isMin) =>
  Array.isArray(want)
    ? typeof got === 'number' && got >= want[0] && got <= want[1]
    : (isMin && got === 0 ? null : (got ?? null)) === want

/** Per-field and exact-match comparison of a resulting state with the expected one. */
export function score(got, expect) {
  const fields = new Set([...Object.keys(got), ...Object.keys(expect)])
  const wrong = []
  for (const f of fields) {
    const g = got[f]
    const e = expect[f]
    if (!g || !e) {
      wrong.push(f)
    } else if (RANGE_FIELDS.includes(f)) {
      if (
        !boundOk(g.min, e.min, true) ||
        !boundOk(g.max, e.max) ||
        (g.include_unknown ?? true) !== e.include_unknown
      )
        wrong.push(f)
    } else {
      const a = [...g].sort().join('|')
      const b = [...e].sort().join('|')
      if (a !== b) wrong.push(f)
    }
  }
  return { exact: wrong.length === 0, wrong }
}

/** First balanced JSON object in a free-text completion (unconstrained runtimes). */
export function extractJson(text) {
  const start = text.indexOf('{')
  if (start < 0) return null
  let depth = 0
  let inStr = false
  for (let i = start; i < text.length; i++) {
    const c = text[i]
    if (inStr) {
      if (c === '\\') i++
      else if (c === '"') inStr = false
    } else if (c === '"') inStr = true
    else if (c === '{') depth++
    else if (c === '}' && --depth === 0) {
      try {
        return JSON.parse(text.slice(start, i + 1))
      } catch {
        return null
      }
    }
  }
  return null
}

/** Few-shot turns (deliberately unlike the eval questions). */
export const FEW_SHOT = [
  [
    {},
    'samples from France and Italy',
    { country_iso3: ['FRA', 'ITA'], reply: 'Showing samples from France and Italy.' },
  ],
  [
    { country_iso3: ['FRA', 'ITA'] },
    'only people with hypertension',
    { health_label: ['hypertension'], reply: 'Added hypertension.' },
  ],
  [
    { sex: ['male'] },
    'BMI below 25, and clear the sex filter',
    { bmi: { min: null, max: 25 }, clear: ['sex'], reply: 'BMI up to 25; sex filter removed.' },
  ],
]

/** Chat messages for one case (system + few-shot + earlier turns + question). */
export function messagesFor(vocab, c, format = 'patch', hints = false) {
  const answer = (patch) => JSON.stringify(format === 'ops' ? patchToOps(patch) : patch)
  const msgs = [{ role: 'system', content: systemPrompt(vocab, format) }]
  for (const [state, q, a] of FEW_SHOT) {
    msgs.push({ role: 'user', content: userMessage(state, q) })
    msgs.push({ role: 'assistant', content: answer(a) })
  }
  let state = {}
  for (const [q, a] of c.history ?? []) {
    msgs.push({ role: 'user', content: userMessage(state, q) })
    msgs.push({ role: 'assistant', content: answer(a) })
    state = applyPatch(state, a)
  }
  msgs.push({
    role: 'user',
    content: userMessage(c.state ?? {}, c.q, hints ? hintsFor(vocab, c.q) : ''),
  })
  return msgs
}
