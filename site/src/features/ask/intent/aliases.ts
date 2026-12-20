// Synonyms the Ask model sees as hints and the validator accepts as values (issue #114).
// Static English tables; entries whose target is not in the loaded data are ignored.
// Documented in docs/architecture.md ("Ask: filter intents").

/**
 * Extra names of countries by ISO3 (the name from `countries.json` and the code itself are
 * always accepted). Demonyms are included so that "German samples" resolves.
 */
export const COUNTRY_ALIASES: Record<string, readonly string[]> = {
  ARG: ['Argentine', 'Argentinian'],
  AUS: ['Australian'],
  AUT: ['Austrian'],
  BGD: ['Bangladeshi'],
  BEL: ['Belgian'],
  BRA: ['Brazilian'],
  BFA: ['Burkinabe'],
  CAN: ['Canadian'],
  CHE: ['Swiss', 'Switzerland'],
  CHL: ['Chilean'],
  CHN: ['Chinese', 'PRC'],
  CMR: ['Cameroonian'],
  COL: ['Colombian'],
  CZE: ['Czech', 'Czechia'],
  DEU: ['German', 'Deutschland'],
  DNK: ['Danish'],
  EGY: ['Egyptian'],
  ESP: ['Spanish'],
  EST: ['Estonian'],
  ETH: ['Ethiopian'],
  FIN: ['Finnish'],
  FJI: ['Fijian'],
  FRA: ['French'],
  GBR: [
    'UK',
    'U.K.',
    'United Kingdom',
    'Britain',
    'Great Britain',
    'British',
    'England',
    'English',
    'Scotland',
    'Scottish',
    'Wales',
  ],
  GHA: ['Ghanaian'],
  GRC: ['Greek'],
  HKG: ['Hong Kong'],
  HUN: ['Hungarian'],
  IDN: ['Indonesian'],
  IND: ['Indian'],
  IRL: ['Irish'],
  IRN: ['Iranian'],
  ISR: ['Israeli'],
  ITA: ['Italian'],
  JPN: ['Japanese'],
  KAZ: ['Kazakh'],
  KEN: ['Kenyan'],
  KOR: ['Korea', 'South Korea', 'Korean', 'South Korean', 'Republic of Korea'],
  LUX: ['Luxembourgish'],
  MDG: ['Malagasy'],
  MEX: ['Mexican'],
  MNG: ['Mongolian'],
  MWI: ['Malawian'],
  MYS: ['Malaysian'],
  NGA: ['Nigerian'],
  NLD: ['Dutch', 'Holland', 'The Netherlands'],
  NOR: ['Norwegian'],
  NPL: ['Nepali', 'Nepalese'],
  NZL: ['New Zealander', 'Kiwi'],
  PAK: ['Pakistani'],
  PER: ['Peruvian'],
  PHL: ['Filipino', 'Philippine'],
  POL: ['Polish'],
  PRT: ['Portuguese'],
  RUS: ['Russian', 'Russian Federation'],
  SAU: ['Saudi', 'Saudi Arabian'],
  SGP: ['Singaporean'],
  SLV: ['Salvadoran'],
  SWE: ['Swedish'],
  THA: ['Thai'],
  TUR: ['Turkish', 'Turkiye'],
  TWN: ['Taiwanese'],
  TZA: ['Tanzanian'],
  UGA: ['Ugandan'],
  USA: ['US', 'U.S.', 'U.S.A.', 'United States', 'United States of America', 'America', 'American'],
  VEN: ['Venezuelan'],
  VNM: ['Vietnamese', 'Viet Nam'],
  ZAF: ['South African'],
  ZWE: ['Zimbabwean'],
}

/** Extra names of continents (the continent name itself is always accepted). */
export const CONTINENT_ALIASES: Record<string, readonly string[]> = {
  Africa: ['African'],
  Asia: ['Asian'],
  Europe: ['European', 'EU'],
  'North America': ['North American'],
  'South America': ['South American'],
  Oceania: ['Oceanian', 'Australasia', 'Pacific'],
}

/**
 * Health words and abbreviations -> health labels. A word may map to several labels
 * ("IBD" -> Crohn's disease, ulcerative colitis and the generic IBD label). Labels that are not
 * in the data are ignored. Group-level words ("cancer", "infection") are in `HEALTH_GROUP_ALIASES`.
 */
export const HEALTH_ALIASES: Record<string, readonly string[]> = {
  IBD: ["Crohn's disease", 'ulcerative colitis', 'inflammatory bowel disease'],
  'inflammatory bowel disease': [
    "Crohn's disease",
    'ulcerative colitis',
    'inflammatory bowel disease',
  ],
  CD: ["Crohn's disease"],
  Crohn: ["Crohn's disease"],
  "Crohn's": ["Crohn's disease"],
  Crohns: ["Crohn's disease"],
  UC: ['ulcerative colitis'],
  colitis: ['ulcerative colitis'],
  CRC: ['colorectal cancer'],
  'colon cancer': ['colorectal cancer'],
  'bowel cancer': ['colorectal cancer'],
  adenoma: ['colorectal adenoma'],
  polyps: ['colorectal adenoma'],
  T2D: ['type 2 diabetes'],
  T2DM: ['type 2 diabetes'],
  'type II diabetes': ['type 2 diabetes'],
  T1D: ['type 1 diabetes'],
  T1DM: ['type 1 diabetes'],
  'type I diabetes': ['type 1 diabetes'],
  diabetes: ['type 1 diabetes', 'type 2 diabetes'],
  diabetic: ['type 1 diabetes', 'type 2 diabetes'],
  'pre-diabetes': ['prediabetes'],
  'impaired glucose tolerance': ['prediabetes'],
  MetS: ['metabolic syndrome'],
  obese: ['obesity'],
  'high blood pressure': ['hypertension'],
  cirrhosis: ['liver cirrhosis'],
  CDI: ['Clostridioides difficile infection'],
  'C. diff': ['Clostridioides difficile infection'],
  'C. difficile': ['Clostridioides difficile infection'],
  'Clostridium difficile': ['Clostridioides difficile infection'],
  COVID: ['COVID-19'],
  'SARS-CoV-2': ['COVID-19'],
  coronavirus: ['COVID-19'],
  HIV: ['HIV infection'],
  'HIV-positive': ['HIV infection'],
  PD: ["Parkinson's disease"],
  Parkinson: ["Parkinson's disease"],
  "Parkinson's": ["Parkinson's disease"],
  MS: ['multiple sclerosis'],
  anorexia: ['anorexia nervosa'],
  CF: ['cystic fibrosis'],
  preterm: ['preterm infant', 'healthy preterm infant'],
  premature: ['preterm infant', 'healthy preterm infant'],
  healthy: ['healthy', 'control'],
  controls: ['healthy', 'control'],
  'healthy controls': ['healthy', 'control'],
  'general population': ['population-based cohort'],
  'population cohort': ['population-based cohort'],
}

/** Group-level health words -> `health.json` group id. */
export const HEALTH_GROUP_ALIASES: Record<string, string> = {
  cancer: 'cancer',
  cancers: 'cancer',
  tumour: 'cancer',
  tumor: 'cancer',
  oncology: 'cancer',
  infection: 'infection',
  infections: 'infection',
  'infectious disease': 'infection',
  metabolic: 'metabolic',
  cardiometabolic: 'metabolic',
  cardiovascular: 'metabolic',
  neurological: 'neurological',
  psychiatric: 'neurological',
  neurodegenerative: 'neurological',
  gastrointestinal: 'gi_ibd',
  GI: 'gi_ibd',
  liver: 'gi_ibd',
  'other disease': 'other_disease',
}

export const SEX_ALIASES: Record<string, string> = {
  women: 'female',
  woman: 'female',
  females: 'female',
  girls: 'female',
  girl: 'female',
  F: 'female',
  men: 'male',
  man: 'male',
  males: 'male',
  boys: 'male',
  boy: 'male',
  M: 'male',
}

export const ANTIBIOTICS_ALIASES: Record<string, string> = {
  true: 'yes',
  'on antibiotics': 'yes',
  'antibiotic use': 'yes',
  'antibiotic users': 'yes',
  treated: 'yes',
  false: 'no',
  none: 'no',
  'no antibiotics': 'no',
  'antibiotic-free': 'no',
  'not on antibiotics': 'no',
  untreated: 'no',
}

/** Words for missing values, accepted for every set field. */
export const UNKNOWN_ALIASES: readonly string[] = [
  'unknown',
  'missing',
  'not reported',
  'unreported',
  'n/a',
  'na',
  'null',
]

/** Age words -> age range in years (inclusive bounds; a missing bound is open). */
export interface AgeWord {
  words: readonly string[]
  min?: number
  max?: number
}

export const AGE_WORDS: readonly AgeWord[] = [
  { words: ['infants', 'infant', 'babies', 'baby', 'newborns', 'neonates'], max: 2 },
  { words: ['children', 'child', 'kids', 'paediatric', 'pediatric', 'minors'], max: 17 },
  { words: ['teenagers', 'teens', 'adolescents'], min: 13, max: 19 },
  { words: ['adults', 'adult', 'grown-ups'], min: 18 },
  { words: ['young adults'], min: 18, max: 35 },
  { words: ['middle-aged', 'middle aged'], min: 40, max: 64 },
  { words: ['elderly', 'older adults', 'seniors', 'old people', 'aged'], min: 65 },
]
