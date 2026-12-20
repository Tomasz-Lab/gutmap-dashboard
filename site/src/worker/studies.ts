// Per-study metadata (issue #89): accession -> display name, publication PMID and year, built
// once in the worker from the sample columns so the study filter can credit the publication.
import { UNKNOWN, type Column, type Dataset } from '../engine'

export interface StudyInfo {
  /** Display name (`dataset`), e.g. `Author_2022 (PRJEB123)`; `null` when unknown. */
  dataset: string | null
  /** PubMed ID as a string of digits; `null` when no sample of the study has one. */
  pmid: string | null
  /** Publication year; `null` when unknown. */
  pubYear: number | null
}

/** Accession -> study info. Unknown accessions are left out. */
export type StudyLookup = Record<string, StudyInfo>

const STUDY = 'study_accession'
const DATASET = 'dataset'
const PMID = 'paper_pmid'
const PUB_YEAR = 'pub_year'

/** Value of row `i` as a string, or `null` when missing / unknown. */
function stringAt(column: Column | undefined, i: number): string | null {
  if (!column) return null
  if (column.kind === 'cat') {
    const code = column.codes[i]!
    return code === column.unknownCode ? null : column.values[code]!
  }
  if (column.kind === 'num') {
    const v = column.values[i]!
    return Number.isNaN(v) ? null : String(v)
  }
  const v = column.values[i]!.trim()
  return v === '' || v === UNKNOWN ? null : v
}

/** Compares numerically when both are numbers, otherwise as strings. */
function compareValues(a: string, b: string): number {
  const na = Number(a)
  const nb = Number(b)
  if (Number.isFinite(na) && Number.isFinite(nb) && na !== nb) return na - nb
  return a < b ? -1 : a > b ? 1 : 0
}

/** The most frequent value; ties go to the smallest one. `null` for no values. */
export function mostFrequent(counts: Map<string, number>): string | null {
  let best: string | null = null
  let bestCount = 0
  for (const [value, count] of counts) {
    if (count > bestCount || (count === bestCount && compareValues(value, best!) < 0)) {
      best = value
      bestCount = count
    }
  }
  return best
}

interface Tally {
  dataset: Map<string, number>
  pmid: Map<string, number>
  pubYear: Map<string, number>
}

function add(map: Map<string, number>, value: string | null) {
  if (value !== null) map.set(value, (map.get(value) ?? 0) + 1)
}

/**
 * Builds the study lookup. A study whose samples disagree takes the most frequent known value
 * of each field (ties: the smallest PMID / year, the first dataset name in sort order).
 */
export function buildStudyLookup(dataset: Dataset): StudyLookup {
  const study = dataset.byName[STUDY]
  if (!study) return {}
  const datasetCol = dataset.byName[DATASET]
  const pmidCol = dataset.byName[PMID]
  const yearCol = dataset.byName[PUB_YEAR]

  const tallies = new Map<string, Tally>()
  for (let i = 0; i < dataset.rowCount; i++) {
    const accession = stringAt(study, i)
    if (accession === null) continue
    let tally = tallies.get(accession)
    if (!tally) {
      tally = { dataset: new Map(), pmid: new Map(), pubYear: new Map() }
      tallies.set(accession, tally)
    }
    add(tally.dataset, stringAt(datasetCol, i))
    add(tally.pmid, stringAt(pmidCol, i))
    add(tally.pubYear, stringAt(yearCol, i))
  }

  const out: StudyLookup = {}
  for (const [accession, tally] of tallies) {
    const year = mostFrequent(tally.pubYear)
    out[accession] = {
      dataset: mostFrequent(tally.dataset),
      pmid: mostFrequent(tally.pmid),
      pubYear: year === null ? null : Number(year),
    }
  }
  return out
}
