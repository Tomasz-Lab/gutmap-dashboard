import { useMemo, useState } from 'react'
import { formatCount } from '../../components/layout'
import { formatShare } from '../../components/map/mapData'
import { UNKNOWN } from '../../engine'
import styles from './MapPanel.module.css'

export interface CountryTableProps {
  /** Samples per ISO3 code (as given to the map, `unknown` included). */
  counts: Readonly<Record<string, number>>
  total: number
  names: Readonly<Record<string, string>>
  selected: readonly string[]
}

/**
 * The map's data as a table, behind a disclosure: a text alternative to the canvas for screen
 * reader and keyboard users. Rows are only rendered while it is open.
 */
export function CountryTable({ counts, total, names, selected }: CountryTableProps) {
  const [open, setOpen] = useState(false)
  const rows = useMemo(
    () =>
      Object.entries(counts)
        .filter(([, n]) => n > 0)
        .map(([iso3, count]) => ({
          iso3,
          count,
          name: iso3 === UNKNOWN ? 'Unknown' : (names[iso3] ?? iso3),
        }))
        .sort(
          (a, b) =>
            Number(a.iso3 === UNKNOWN) - Number(b.iso3 === UNKNOWN) ||
            b.count - a.count ||
            a.name.localeCompare(b.name),
        ),
    [counts, names],
  )
  const selectedSet = new Set(selected)
  return (
    <details
      className={styles.details}
      onToggle={(event) => setOpen(event.currentTarget.open)}
      data-testid="map-table"
    >
      <summary className={styles.summary}>View as table ({rows.length} countries)</summary>
      {open && (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <caption className="visually-hidden">Samples by country</caption>
            <thead>
              <tr>
                <th scope="col">Country</th>
                <th scope="col" className={styles.num}>
                  Samples
                </th>
                <th scope="col" className={styles.num}>
                  Share
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.iso3}>
                  <th scope="row">
                    {row.name}
                    {selectedSet.has(row.iso3) && <span className={styles.tag}> (filtered)</span>}
                  </th>
                  <td className={styles.num}>{formatCount(row.count)}</td>
                  <td className={styles.num}>{formatShare(row.count, total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </details>
  )
}
