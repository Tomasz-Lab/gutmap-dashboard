import { formatCount } from '../../components/layout/format'
import type { FilterState } from '../../engine'
import styles from './Landing.module.css'
import { countryFilters } from './route'
import type { CountrySummary } from './summary'

export interface CountryIndexProps {
  /** `summary.json` → `per_country` (sorted by samples, desc). */
  countries: CountrySummary[]
  unknownCountrySamples: number
  onSelect: (filters: FilterState) => void
}

/**
 * "Table 1": every sampled country as a button that opens the dashboard filtered to it. The
 * keyboard and screen-reader alternative to clicking the atlas (and the way in on screens too
 * small for the figure).
 */
export function CountryIndex({ countries, unknownCountrySamples, onSelect }: CountryIndexProps) {
  return (
    <section className={styles.index} aria-labelledby="country-index-title">
      <h2 id="country-index-title" className={styles.indexTitle}>
        <b>Table 1</b> Samples by country
      </h2>
      <p className={styles.indexNote}>
        Choose a country to open the dashboard filtered to it.
        {unknownCountrySamples > 0 &&
          ` ${formatCount(unknownCountrySamples)} sample${unknownCountrySamples === 1 ? ' has' : 's have'} no known country.`}
      </p>
      <ul className={styles.indexList}>
        {countries.map((c) => (
          <li key={c.iso3}>
            <button type="button" onClick={() => onSelect(countryFilters(c.iso3))}>
              <span className={styles.indexName}>{c.name}</span>
              <span className={styles.indexCount}>
                {formatCount(c.samples)} {c.samples === 1 ? 'sample' : 'samples'} · {c.studies}{' '}
                {c.studies === 1 ? 'study' : 'studies'}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
