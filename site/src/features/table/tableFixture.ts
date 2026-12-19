// Test data for the table and export bar: a small dataset with `columns.json` metadata.
import { categoricalColumn, createDataset, numericColumn, textColumn } from '../../engine'
import type { ColumnMeta, DataLoader } from '../../worker/loader'
import { fixtureLoader } from '../../test/dashboardClient'

const meta = (
  name: string,
  label: string,
  kind: ColumnMeta['kind'],
  group: string,
  default_visible: boolean,
): ColumnMeta => ({ name, label, kind, group, filter: 'none', default_visible })

export const tableColumns: ColumnMeta[] = [
  meta('run_accession', 'Run accession', 'id', 'identity', true),
  meta('study_accession', 'Study (BioProject)', 'cat', 'identity', true),
  meta('paper_pmid', 'PMID', 'text', 'identity', true),
  meta('sex', 'Sex', 'cat', 'host', true),
  meta('age_years', 'Age', 'num', 'host', true),
  meta('subject_id', 'Subject ID', 'text', 'identity', false),
]

export const tableLoader: DataLoader = {
  async load() {
    const base = await fixtureLoader.load()
    const dataset = createDataset([
      textColumn('run_accession', ['SRRSYN1', 'SRRSYN2', 'SRRSYN3', 'SRRSYN4'], 'id'),
      categoricalColumn('study_accession', ['PRJSYN1', 'PRJSYN1', 'PRJSYN2', null]),
      textColumn('paper_pmid', ['99000001', '99000001', null, '99000002']),
      categoricalColumn('sex', ['female', 'male', 'unknown', 'female']),
      numericColumn('age_years', [31.2, null, 2, 70]),
      textColumn('subject_id', ['s1', 's2', 's3', 's4']),
    ])
    return { ...base, dataset, columns: tableColumns }
  },
}
