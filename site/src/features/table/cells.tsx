import type { ReactNode } from 'react'
import { enaBrowserUrl } from '../../components/filters/links'
import type { CellValue } from '../../worker/rows'
import type { ColumnDef } from './tableView'
import styles from './TablePanel.module.css'

/** PubMed page of a PMID. */
export function pubmedUrl(pmid: string): string {
  return `https://pubmed.ncbi.nlm.nih.gov/${encodeURIComponent(pmid)}/`
}

/** Columns linked to their source so the original authors get credit. */
const LINKS: Record<string, (value: string) => string> = {
  study_accession: enaBrowserUrl,
  paper_pmid: pubmedUrl,
}

const decimal = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 })
const integer = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })

/** Years and other identifiers read badly with thousands separators. */
const PLAIN_NUMBERS = new Set(['pub_year'])

export function formatCell(column: ColumnDef, value: CellValue): string {
  if (value == null) return 'unknown'
  if (typeof value === 'number') {
    if (PLAIN_NUMBERS.has(column.name)) return String(value)
    return Number.isInteger(value) ? integer.format(value) : decimal.format(value)
  }
  return value
}

export function renderCell(column: ColumnDef, value: CellValue): ReactNode {
  if (value == null) return <span className={styles.unknown}>unknown</span>
  const text = formatCell(column, value)
  const link = LINKS[column.name]
  if (link && typeof value === 'string') {
    return (
      <a
        href={link(value)}
        className={styles.link}
        target="_blank"
        rel="noopener noreferrer"
        title={text}
      >
        {text}
      </a>
    )
  }
  return <span title={text}>{text}</span>
}

/** Grid track per column: identifiers and long labels get more room. */
export function columnWidth(column: ColumnDef): string {
  if (column.name === 'dataset' || column.name.endsWith('_raw')) return 'minmax(13rem, 1.6fr)'
  if (column.name === 'health_label' || column.name === 'country') return 'minmax(10rem, 1.2fr)'
  if (column.kind === 'id') return 'minmax(9.5rem, 1fr)'
  if (column.kind === 'num') return 'minmax(6.5rem, 0.7fr)'
  return 'minmax(8rem, 1fr)'
}
