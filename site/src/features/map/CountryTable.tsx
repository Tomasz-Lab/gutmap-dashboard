import { useMemo } from 'react'
import { formatCount } from '../../components/layout'
import { formatShare } from '../../components/map/mapData'
import { UNKNOWN } from '../../engine'
import styles from './MapPanel.module.css'

export interface CountryTableProps {
  /** Id for the "View as table" button's `aria-controls`. */
  id: string
  /** Whether the table is shown (the button in the figure's controls toggles it). */
  open: boolean
  /** Samples per ISO3 code, as coloured on the map (`mapDisplay`; `unknown` included). */
  counts: Readonly<Record<string, number>>
  /** With a country filter: the other countries and what each would add (`mapDisplay`). */
  addable?: Readonly<Record<string, number>> | null
  total: number
  names: Readonly<Record<string, string>>
  selected: readonly string[]
}

interface Row {
  iso3: string
  count: number
  name: string
}

function toRows(
  counts: Readonly<Record<string, number>>,
  names: Readonly<Record<string, string>>,
): Row[] {
  return Object.entries(counts)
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
    )
}

/**
 * The map's data as a table, behind the "View as table" disclosure button: a text alternative
 * to the canvas for screen reader and keyboard users. Rows are only rendered while it is open.
 * With a country filter it follows the map: the selected countries first, with their counts and
 * shares of the selection, then a "Not selected" group with what each other country would add
 * (no share: those samples are not in the selection).
 */
export function CountryTable({
  id,
  open,
  counts,
  addable,
  total,
  names,
  selected,
}: CountryTableProps) {
  const rows = useMemo(() => toRows(counts, names), [counts, names])
  const otherRows = useMemo(() => (addable ? toRows(addable, names) : []), [addable, names])
  const selectedSet = new Set(selected)
  return (
    <div id={id} className={styles.details} hidden={!open} data-testid="map-table">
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
            {otherRows.length > 0 && (
              <tbody data-testid="map-table-addable">
                <tr>
                  <th scope="colgroup" colSpan={3} className={styles.group}>
                    Not selected · samples each would add
                  </th>
                </tr>
                {otherRows.map((row) => (
                  <tr key={row.iso3} className={styles.addable}>
                    <th scope="row">{row.name}</th>
                    <td className={styles.num}>{formatCount(row.count)}</td>
                    <td className={styles.num}>{'\u2013'}</td>
                  </tr>
                ))}
              </tbody>
            )}
          </table>
        </div>
      )}
    </div>
  )
}
